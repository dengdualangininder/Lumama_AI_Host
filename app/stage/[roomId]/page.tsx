import { StageClient } from "@/components/stage/StageClient";
import { getInitialStageProjection } from "@/lib/store/memory";

type StagePageProps = {
  params: Promise<{ roomId: string }>;
};

export default async function StagePage({ params }: StagePageProps) {
  const { roomId } = await params;
  return <StageClient projection={getInitialStageProjection(roomId)} />;
}
