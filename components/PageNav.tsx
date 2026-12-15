import Link from "next/link";
import UserNav from "@/components/UserNav";
import ThemeToggle from "@/components/ThemeToggle";

const links = [
  { href: "/learn", label: "Learn" },
  { href: "/review", label: "Review" },
  { href: "/listening", label: "Listening" },
  { href: "/speaking", label: "Speaking" },
] as const;

export default function PageNav({ active }: { active: (typeof links)[number]["href"] }) {
  return (
    <nav className="page-header-nav" aria-label="Main">
      <UserNav />
      <div className="page-header-divider" />
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={"ui-button" + (l.href === active ? " is-active" : "")}
          aria-current={l.href === active ? "page" : undefined}
        >
          {l.label}
        </Link>
      ))}
      <div className="page-header-divider" />
      <ThemeToggle />
    </nav>
  );
}
