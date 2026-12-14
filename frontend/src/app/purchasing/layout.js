import PermissionGate from '../../components/PermissionGate';

export default function Layout({ children }) {
  return <PermissionGate need="purchases.view" label="Purchasing">{children}</PermissionGate>;
}
