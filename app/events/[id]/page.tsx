import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { uniqueFriends } from "@/lib/friends";
import { EventDetailClient } from "@/components/EventDetailClient";
import type { EventRow, EventTrade } from "@/lib/events";
import type { EventRound, ParticipantDeck } from "@/lib/eventRounds";

export default async function EventPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: events }, { data: trades }, { data: friendships }, { data: rounds }, { data: decks }] = await Promise.all([
    supabase.rpc("my_events"),
    supabase.rpc("event_trades", { p_event: params.id }),
    supabase.rpc("my_friendships"),
    supabase.rpc("event_rounds_list", { p_event: params.id }),
    supabase.rpc("event_participant_decks", { p_event: params.id }),
  ]);
  const event = ((events ?? []) as EventRow[]).find((e) => e.id === params.id);
  if (!event) notFound();
  const friends = uniqueFriends(friendships ?? []).map((f) => ({ id: f.other_user_id, email: f.other_user_email }));

  return <EventDetailClient me={user.id} event={event} trades={(trades ?? []) as EventTrade[]}
      friends={friends}
      rounds={(rounds ?? []) as EventRound[]}
      decks={(decks ?? []) as ParticipantDeck[]}
    />;
}
