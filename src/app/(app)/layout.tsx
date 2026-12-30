import Sidebar from "@/components/Sidebar";
import AiChatWidget from "@/components/ai/AiChatWidget";
import TicketChangeToaster from "@/components/notifications/TicketChangeToaster";
import ToastHost from "@/components/ui/ToastHost";
import DialogHost from "@/components/ui/DialogHost";
import TopScrollbars from "@/components/ui/TopScrollbars";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="ui-app">
      <a className="ui-skip" href="#main">
        Salta al contenuto
      </a>

      <Sidebar />

      <main id="main" tabIndex={-1} className="ui-main">
        {children}
      </main>

      <AiChatWidget />
      <TicketChangeToaster />
      <ToastHost />
      <DialogHost />
      <TopScrollbars />
    </div>
  );
}
