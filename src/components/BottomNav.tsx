import { Link } from "@tanstack/react-router";
import { Package, ListChecks, ShoppingCart, History } from "lucide-react";

const tabs = [
  { to: "/itens", label: "Itens", icon: Package },
  { to: "/listas", label: "Listas", icon: ListChecks },
  { to: "/comprar", label: "Comprar", icon: ShoppingCart },
  { to: "/historico", label: "Histórico", icon: History },
] as const;

export function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-2xl grid-cols-4">
        {tabs.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex flex-col items-center gap-1 px-2 py-3 text-xs text-muted-foreground transition-colors data-[status=active]:text-primary"
              activeProps={{ className: "text-primary" }}
            >
              <Icon className="h-6 w-6" />
              <span className="font-medium">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
