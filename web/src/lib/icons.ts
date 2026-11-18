// Icons used by decisions (option lists, tiles, the lines above the box). Names come from the
// engine (`icon` on an option), so the contract stays plain JSON.

import {
  Candy, CircleDollarSign, Citrus, Droplets, Feather, Flame, Flower2, Gauge, Heart, Leaf, Moon,
  PartyPopper, Sparkles, TreePine, UtensilsCrossed, WavesHorizontal, type LucideIcon,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  citrus: Citrus, water: WavesHorizontal, leaf: Leaf, clean: Droplets,
  flame: Flame, tree: TreePine, candy: Candy, flower: Flower2, feather: Feather,
  heart: Heart, party: PartyPopper, dinner: UtensilsCrossed,
  // Fallbacks per reading type (lines above the box).
  accord: Droplets, occasion: Moon, intensity: Gauge, budget: CircleDollarSign, thinking: Sparkles,
}
