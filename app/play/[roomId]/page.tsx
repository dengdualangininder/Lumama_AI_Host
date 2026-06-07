import { PlayerClient } from "@/components/play/PlayerClient";

type PlayerPageProps = {
  params: Promise<{ roomId: string }>;
};

export default async function PlayerPage({ params }: PlayerPageProps) {
  const { roomId } = await params;
  return <PlayerClient roomId={roomId} />;
}
