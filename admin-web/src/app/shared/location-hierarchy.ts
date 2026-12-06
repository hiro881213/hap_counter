import { locationLevel, type LocationInfo, type LocationLevel } from './location-catalog';

export interface LocationNode {
  readonly location: LocationInfo;
  readonly level: LocationLevel;
  readonly children: LocationNode[];
}

function prefectureKey(location: LocationInfo): string {
  return `${location.majorCategoryId}/${location.middleCategoryId}`;
}

export function buildLocationHierarchy(locations: readonly LocationInfo[]) {
  const nodes = locations.map((location): LocationNode => ({
    location,
    level: locationLevel(location),
    children: [],
  }));
  const regionNodes = new Map<string, LocationNode>();
  const prefectureNodes = new Map<string, LocationNode>();
  const regions: LocationInfo[] = [];
  const prefectures: LocationInfo[] = [];
  for (const node of nodes) {
    if (node.level === 'region') {
      regionNodes.set(node.location.majorCategoryId, node);
      regions.push(node.location);
    } else if (node.level === 'prefecture') {
      prefectureNodes.set(prefectureKey(node.location), node);
      prefectures.push(node.location);
    }
  }

  const roots: LocationNode[] = [];
  for (const node of nodes) {
    let parent: LocationNode | undefined;
    if (node.level === 'district') {
      parent = prefectureNodes.get(prefectureKey(node.location));
    } else if (node.level === 'prefecture') {
      parent = regionNodes.get(node.location.majorCategoryId);
    }
    (parent?.children ?? roots).push(node);
  }
  return { roots, regions, prefectures };
}

export function visibleLocationRows(
  nodes: readonly LocationNode[],
  expandedIds: ReadonlySet<string>,
): LocationNode[] {
  const rows: LocationNode[] = [];
  function appendBranch(branch: readonly LocationNode[]): void {
    for (const node of branch) {
      rows.push(node);
      if (expandedIds.has(node.location.identifierId)) {
        appendBranch(node.children);
      }
    }
  }

  appendBranch(nodes);
  return rows;
}
