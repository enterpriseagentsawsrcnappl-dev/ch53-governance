import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '../api/client';
import type { Role } from '../api/types';

export const DEMO_TENANT = 'tenant-demo';

interface SessionContextValue {
  session: Session;
  setRole: (role: Role) => void;
  setTenant: (tenant: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * The operator's tenant and role. The API trusts these headers only because a gateway sets
 * them in production; this console simply sends what is selected here. Nothing is stored.
 */
export function SessionProvider({ children, initialRole = 'compliance', initialTenant = DEMO_TENANT }: {
  children: ReactNode;
  initialRole?: Role;
  initialTenant?: string;
}) {
  const [tenant, setTenant] = useState(initialTenant);
  const [role, setRole] = useState<Role>(initialRole);
  const value = useMemo(
    () => ({ session: { tenant, role }, setRole, setTenant }),
    [tenant, role],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (value === null) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
