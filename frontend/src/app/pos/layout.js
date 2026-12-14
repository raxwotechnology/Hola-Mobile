import PermissionGate from '../../components/PermissionGate';

export default function Layout({ children }) {
  return <PermissionGate need="pos.view" label="the POS register">{children}</PermissionGate>;
}
