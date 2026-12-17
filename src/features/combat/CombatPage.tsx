import { useStore } from '../../lib/store';
import SetupView from './SetupView';
import CombatView from './CombatView';
import './combat.css';

export default function CombatPage() {
  const combat = useStore((s) => s.combat);
  return combat ? <CombatView combat={combat} /> : <SetupView />;
}
