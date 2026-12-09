import { useQuery } from '@tanstack/react-query';
import type { ObjectDef, FieldDef } from '@scos/kernel';
import { get } from './api';

export type DefField = FieldDef & { restricted?: boolean };
export type Def = Omit<ObjectDef, 'fields'> & { version: number; fields: DefField[] };
export interface Me {
  id: string;
  name: string;
  email: string;
  title?: string;
  avatar_color?: string;
  roles: string[];
  roleDefs: { key: string; label: string; home?: string; color?: string }[];
  admin: boolean;
  portal: boolean;
  kind: string;
  accountId?: string | null;
  objects: Record<string, Record<string, string>>;
  fieldClasses: string[];
}
export interface UserLite {
  id: string;
  name: string;
  email: string;
  title?: string;
  avatar_color?: string;
  roles: string[];
  kind: string;
  active: boolean;
  manager_id?: string | null;
}

export const useMe = () => useQuery<Me>({ queryKey: ['me'], queryFn: () => get('/auth/me'), staleTime: 60_000, retry: false });
export const useDefs = () => useQuery<Def[]>({ queryKey: ['defs'], queryFn: () => get('/meta/objects'), staleTime: 60_000 });
export const useUsers = () => useQuery<UserLite[]>({ queryKey: ['users'], queryFn: () => get('/users'), staleTime: 300_000 });
export function useDef(api?: string) {
  const q = useDefs();
  return { ...q, data: q.data?.find((d) => d.apiName === api) };
}

export const AREAS: { key: string; label: string; icon: string }[] = [
  { key: 'customers', label: 'Customers', icon: 'Handshake' },
  { key: 'work', label: 'Work', icon: 'Briefcase' },
  { key: 'money', label: 'Money', icon: 'IndianRupee' },
  { key: 'people', label: 'People', icon: 'Users' },
  { key: 'custom', label: 'Custom', icon: 'Puzzle' },
];
