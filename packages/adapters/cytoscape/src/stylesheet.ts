import type cytoscape from 'cytoscape';

/** Hoja de estilo del adaptador, para usarla también con una instancia propia. */
export function cytoscapeStylesheet(): cytoscape.StylesheetJson {
  return [
    {
      selector: '.kg-node',
      style: {
        width: 'data(size)',
        height: 'data(size)',
        'background-color': 'data(color)',
        label: 'data(label)',
        'font-size': 12,
        'text-valign': 'bottom',
        'text-margin-y': 4,
        'min-zoomed-font-size': 8,
      },
    },
    {
      selector: '.kg-edge',
      style: {
        width: 'data(width)',
        'line-color': 'data(color)',
        'target-arrow-color': 'data(color)',
        // `bezier` separa las relaciones paralelas y dibuja los bucles.
        'curve-style': 'bezier',
        label: 'data(label)',
        'font-size': 10,
        'text-rotation': 'autorotate',
      },
    },
    {
      selector: '.kg-edge[arrow = "triangle"]',
      style: { 'target-arrow-shape': 'triangle' },
    },
    {
      selector: '.kg-edge[lineStyle = "dashed"]',
      style: { 'line-style': 'dashed' },
    },
    {
      selector: '.kg-community',
      style: {
        label: 'data(label)',
        shape: 'round-rectangle',
        padding: '16px',
        'background-opacity': 0.06,
        'border-width': 1,
        'border-opacity': 0.3,
        'text-valign': 'top',
        'font-size': 12,
      },
    },
    {
      selector: '.kg-selected',
      style: { 'border-width': 4, 'border-color': '#f59e0b', 'z-index': 10 },
    },
    {
      selector: '.kg-hovered, .kg-node.kg-highlighted',
      style: { 'border-width': 2, 'border-color': '#f59e0b', 'z-index': 9 },
    },
    { selector: '.kg-dimmed', style: { opacity: 0.2 } },
  ];
}
