import PermissionGate from '../../components/PermissionGate';

export default function Layout({ children }) {
  return <PermissionGate need="reports.view" label="Reports">{children}</PermissionGate>;
}
