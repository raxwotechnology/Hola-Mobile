import PermissionGate from '../../components/PermissionGate';

export default function Layout({ children }) {
  return <PermissionGate need="inventory.view" label="Inventory">{children}</PermissionGate>;
}
