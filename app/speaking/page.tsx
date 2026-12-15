import Speaking from "@/components/speaking/Speaking";
import { transcriptOnly } from "@/lib/speaking/preview";
export default function Page() {
  return <Speaking preview={transcriptOnly()} />;
}
