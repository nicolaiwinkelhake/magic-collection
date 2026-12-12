import { redirect } from "next/navigation";

// Der Deck-Check lebt jetzt im Deck (Reiter „Check“) – alte Links leiten dorthin.
export default function DeckAnalysisPage({ params }: { params: { id: string } }) {
  redirect(`/decks/${params.id}?tab=check`);
}
