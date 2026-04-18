import { ReactNode } from "react";
import { Activity, LayoutDashboard } from "lucide-react";

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground font-sans">
      <aside className="w-64 flex-shrink-0 border-r bg-card flex flex-col">
        <div className="h-16 flex items-center px-6 border-b">
          <div className="flex items-center gap-2 text-primary font-bold tracking-tight">
            <Activity className="h-5 w-5" />
            <span className="text-lg">ProcOps Monitor</span>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-4">
          <ul className="space-y-1 px-3">
            <li>
              <span className="flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium bg-primary text-primary-foreground">
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </span>
            </li>
          </ul>
        </nav>
        <div className="p-4 border-t text-xs text-muted-foreground">
          System Status: <span className="text-green-500 font-medium">Online</span>
        </div>
      </aside>
      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 flex items-center justify-between px-8 border-b bg-card">
          <h1 className="text-xl font-semibold tracking-tight">Operations Dashboard</h1>
          <div className="flex items-center gap-4">
            <div className="text-sm text-muted-foreground flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-green-500"></div>
              Live Data
            </div>
            <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-sm font-medium text-foreground">
              ME
            </div>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto bg-muted/30 p-8">
          <div className="max-w-7xl mx-auto space-y-8">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
