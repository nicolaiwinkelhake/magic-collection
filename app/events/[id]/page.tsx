import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { uniqueFriends } from "@/lib/friends";
import { EventDetailClient } from "@/components/EventDetailClient";
import type { EventRow, EventTrade } from "@/lib/events";

export default async function EventPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: events }, { data: trades }, { data: friendships }] = await Promise.all([
    supabase.rpc("my_events"),
    supabase.rpc("event_trades", { p_event: params.id }),
    supabase.rpc("my_friendships"),
  ]);
  const event = ((events ?? []) as EventRow[]).find((e) => e.id === params.id);
  if (!event) notFound();
  const friends = uniqueFriends(friendships ?? []).map((f) => ({ id: f.other_user_id, email: f.other_user_email }));

  return <EventDetailClient me={user.id} event={event} trades={(trades ?? []) as EventTrade[]} friends={friends} />;
}
