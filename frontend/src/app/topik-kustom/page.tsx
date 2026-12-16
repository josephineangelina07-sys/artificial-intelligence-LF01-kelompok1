import { AppShell } from "@/components/shell/AppShell";
import { CustomTopicClient } from "@/components/customDigest/CustomTopicClient";

export default function CustomTopicPage() {
  return (
    <AppShell activeTab="custom">
      <CustomTopicClient />
    </AppShell>
  );
}
