// Fonction Supabase « vestiaire-push » : envoie les notifications du Vestiaire.
//
// Appelée par la base (pg_net) dès qu'une notification attend dans public.vest_notifs.
// Elle ne fait que vider cette file : l'appeler sans raison n'envoie rien. La vérification
// du JWT est donc désactivée (voir docs/vestiaire.md).
//
// Secrets à renseigner dans Supabase (Edge Functions → Secrets) :
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (nom: string): string => {
  const v = Deno.env.get(nom);
  if (!v) throw new Error(`secret manquant : ${nom}`);
  return v;
};

webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

type Notif = {
  id: number; groupe: string; type: string; titre: string; texte: string;
  cible: string; auteur: string | null;
};
type Appareil = { endpoint: string; p256dh: string; auth: string };

// Plusieurs événements créés d'un coup (séance répétée sur 8 semaines…) : une seule notification
function regrouper(notifs: Notif[]): Notif[] {
  const sortie: Notif[] = [];
  const evts = new Map<string, Notif[]>();
  for (const n of notifs) {
    if (n.type !== "evenement") { sortie.push(n); continue; }
    const cle = `${n.groupe}|${n.auteur ?? ""}`;
    evts.set(cle, [...(evts.get(cle) ?? []), n]);
  }
  for (const lot of evts.values()) {
    if (lot.length === 1) { sortie.push(lot[0]); continue; }
    const titres = [...new Set(lot.map((n) => n.titre.replace(/^Nouveau au planning : /, "")))];
    sortie.push({
      ...lot[0],
      titre: `${lot.length} nouveaux événements au planning`,
      texte: `${titres.slice(0, 3).join(", ")}${titres.length > 3 ? "…" : ""} · Mets tes présences !`,
    });
  }
  return sortie;
}

async function envoyer(n: Notif): Promise<number> {
  const { data, error } = await db.rpc("vest_destinataires", {
    p_groupe: n.groupe, p_cible: n.cible, p_exclu: n.auteur,
  });
  if (error) throw error;
  const charge = JSON.stringify({
    titre: n.titre, texte: n.texte, tag: `vestiaire-${n.type}`, url: "vestiaire.html",
  });
  let ok = 0;
  await Promise.all((data as Appareil[]).map(async (a) => {
    try {
      await webpush.sendNotification(
        { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, charge,
        { TTL: 60 * 60 * 24, urgency: "normal" },
      );
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // Appareil désabonné ou appli désinstallée : on l'oublie
      if (code === 404 || code === 410) {
        await db.from("vest_abonnements").delete().eq("endpoint", a.endpoint);
      } else {
        console.error("envoi échoué", code, (e as Error).message);
      }
    }
  }));
  return ok;
}

Deno.serve(async () => {
  try {
    const { data, error } = await db.rpc("vest_notifs_a_envoyer");
    if (error) throw error;
    let envoyes = 0;
    for (const n of regrouper((data ?? []) as Notif[])) envoyes += await envoyer(n);
    return Response.json({ notifications: (data ?? []).length, envoyes });
  } catch (e) {
    console.error(e);
    return Response.json({ erreur: (e as Error).message }, { status: 500 });
  }
});
