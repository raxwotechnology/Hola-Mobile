import PermissionGate from '../../components/PermissionGate';

export default function Layout({ children }) {
  return <PermissionGate need="customers.view" label="Customers">{children}</PermissionGate>;
}
