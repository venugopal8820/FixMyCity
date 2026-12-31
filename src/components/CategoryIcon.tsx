import {
  AlertTriangle,
  CircleHelp,
  Construction,
  Droplets,
  Lightbulb,
  TrafficCone,
  Trash2,
  Waves,
} from 'lucide-react';
import type { IssueCategory } from '../lib/database.types';

interface CategoryIconProps {
  category: IssueCategory;
  size?: number;
}

export function CategoryIcon({ category, size = 15 }: CategoryIconProps) {
  switch (category) {
    case 'pothole':
      return <AlertTriangle size={size} />;
    case 'garbage':
      return <Trash2 size={size} />;
    case 'streetlight':
      return <Lightbulb size={size} />;
    case 'water_leak':
      return <Droplets size={size} />;
    case 'drainage':
      return <Waves size={size} />;
    case 'road_damage':
      return <Construction size={size} />;
    case 'traffic_signal':
      return <TrafficCone size={size} />;
    default:
      return <CircleHelp size={size} />;
  }
}
