import PermissionGate from '../../components/PermissionGate';

export default function Layout({ children }) {
  return <PermissionGate need="repairs.view" label="Repairs">{children}</PermissionGate>;
}
