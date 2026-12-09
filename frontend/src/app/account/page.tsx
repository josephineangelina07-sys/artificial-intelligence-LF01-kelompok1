import { AppShell } from "@/components/shell/AppShell";
import { AccountClient } from "@/components/account/AccountClient";

export default function AccountPage() {
  return (
    <AppShell activeTab="account">
      <AccountClient />
    </AppShell>
  );
}
