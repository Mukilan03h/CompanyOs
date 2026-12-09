import * as Icons from 'lucide-react';
import type { LucideProps } from 'lucide-react';

export function Icon({ name, ...p }: { name?: string } & LucideProps) {
  const C = ((name && (Icons as unknown as Record<string, React.ComponentType<LucideProps>>)[name]) || Icons.Box) as React.ComponentType<LucideProps>;
  return <C {...p} />;
}
export const ICON_CHOICES = ['Box', 'Building2', 'Contact', 'Sparkles', 'Target', 'Calculator', 'FileSignature', 'ScrollText', 'FolderKanban', 'Flag', 'ShieldAlert', 'GitPullRequestArrow', 'UserRound', 'UserSearch', 'CalendarRange', 'Clock', 'Wallet', 'ReceiptText', 'Banknote', 'Truck', 'Package', 'Laptop', 'LifeBuoy', 'Ticket', 'BookOpen', 'Briefcase', 'Award', 'Rocket', 'Server', 'Bug', 'Lightbulb', 'Heart', 'Globe', 'Megaphone', 'GraduationCap', 'Handshake', 'KeyRound', 'Layers', 'Map', 'Star'];
