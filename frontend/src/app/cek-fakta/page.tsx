import { AppShell } from "@/components/shell/AppShell";
import { StandaloneFactCheckClient } from "@/components/standaloneFactCheck/StandaloneFactCheckClient";

export default function CekFaktaPage() {
  return (
    <AppShell activeTab="factcheck">
      <StandaloneFactCheckClient />
    </AppShell>
  );
}
