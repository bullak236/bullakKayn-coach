import { describe, expect, it } from 'vitest';
import { ALL_MAP_NODE_IDS } from '@/lib/schemas';
import { loadJungleMapNodes } from '@/lib/mapNodes';

describe('data/jungle-map-nodes.json', () => {
  it('loads and validates all 17 Summoner Rift nodes within 0..1000 coordinate bounds', async () => {
    const mapData = await loadJungleMapNodes();

    expect(mapData.mapId).toBe(11);
    expect(Object.keys(mapData.nodes)).toHaveLength(ALL_MAP_NODE_IDS.length);

    for (const nodeId of ALL_MAP_NODE_IDS) {
      const node = mapData.nodes[nodeId];
      expect(node).toBeDefined();
      expect(node.id).toBe(nodeId);
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(1000);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeLessThanOrEqual(1000);
    }

    // Verify Summoner's Rift map11.png orientation (origin top-left):
    // Top lane is upper-left, Bot lane is lower-right, Mid is center
    expect(mapData.nodes.LANE_TOP.x).toBeLessThan(300);
    expect(mapData.nodes.LANE_TOP.y).toBeLessThan(300);
    expect(mapData.nodes.LANE_BOT.x).toBeGreaterThan(700);
    expect(mapData.nodes.LANE_BOT.y).toBeGreaterThan(700);
    expect(mapData.nodes.BLUE_KRUGS.y).toBeGreaterThan(mapData.nodes.BLUE_GROMP.y);
    expect(mapData.nodes.RED_GROMP.y).toBeGreaterThan(mapData.nodes.RED_KRUGS.y);
  });
});
