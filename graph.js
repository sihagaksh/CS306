/**
 * graph.js
 * Graph visualization for Step Automaton using D3.js force layout.
 * Renders states as nodes, transitions as directed edges.
 */

let _svg, _sim, _width, _height;
let _nodeGroup, _linkGroup, _labelGroup;
let _currentHighlight = new Set(); // IDs of currently active states

const PALETTE = {
  node:         'var(--bg-panel-2)',
  nodeStroke:   'var(--accent)',
  nodeStart:    'var(--accent-2)',
  nodeAccept:   'var(--green)',
  nodeActive:   'var(--gold)',
  nodeStartAccept: 'var(--pink)',
  edgeSeq:      'var(--accent)',
  edgeStep:     'var(--pink)',
  edgeLabel:    'var(--text)',
  text:         'var(--text)',
  textMuted:    'var(--text-muted)',
  background:   'transparent'
};

/**
 * Initialize the D3 visualization in the given container element.
 * @param {HTMLElement} container
 */
export function initGraph (container) {
  container.innerHTML = '';
  _width  = container.clientWidth  || 600;
  _height = container.clientHeight || 400;

  const d3 = window.d3;

  _svg = d3.select(container)
    .append('svg')
    .attr('width',  '100%')
    .attr('height', '100%')
    .attr('viewBox', `0 0 ${_width} ${_height}`)
    .style('background', PALETTE.background);

  // Arrow markers — one per edge type
  const defs = _svg.append('defs');
  defineMarker(defs, 'arrow-seq',  PALETTE.edgeSeq);
  defineMarker(defs, 'arrow-step', PALETTE.edgeStep);
  defineMarker(defs, 'arrow-active', PALETTE.nodeActive);

  // Zoom + pan
  const zoom = d3.zoom().scaleExtent([0.2, 4]).on('zoom', e => {
    root.attr('transform', e.transform);
  });
  _svg.call(zoom);

  const root   = _svg.append('g').attr('class', 'root');
  _linkGroup   = root.append('g').attr('class', 'links');
  _nodeGroup   = root.append('g').attr('class', 'nodes');
  _labelGroup  = root.append('g').attr('class', 'labels');
}

function defineMarker (defs, id, color) {
  defs.append('marker')
    .attr('id', id)
    .attr('viewBox', '0 -5 10 10')
    .attr('refX', 20)    // offset so arrow tip touches node edge
    .attr('refY', 0)
    .attr('markerWidth', 6)
    .attr('markerHeight', 6)
    .attr('orient', 'auto')
    .append('path')
    .attr('d', 'M0,-5L10,0L0,5')
    .attr('fill', color);
}

/**
 * Render (or re-render) the automaton.
 * @param {import('./automaton.js').StepAutomaton} automaton
 * @param {Set<string>} activeStates - IDs of currently active states
 */
export function renderGraph (automaton, activeStates = new Set()) {
  if (!_svg) return;
  const d3 = window.d3;
  _currentHighlight = activeStates;

  // Retrieve old positions if they exist
  const oldNodes = new Map(_nodeGroup ? _nodeGroup.selectAll('g.node').data().map(d => [d.id, d]) : []);

  // ── Build node list ────────────────────────────────────────────────────
  const nodes = [...automaton.states.values()].map(s => {
    const old = oldNodes.get(s.id);
    return {
      id: s.id,
      isStart: s.isStart,
      isAccepting: s.isAccepting,
      x: old?.x,
      y: old?.y,
      fx: old?.fx,
      fy: old?.fy,
      vx: old?.vx,
      vy: old?.vy
    };
  });

  // ── Build edge list ────────────────────────────────────────────────────
  const edges = [];

  if (automaton.eta !== undefined) {
    // It's a StepTuringMachine
    for (const d of automaton.delta) {
      edges.push({ from: d.from, to: d.to, label: `δ(${d.readInput}→R${d.writeRow})`, type: 'sequential' });
    }
    for (const g of automaton.gamma) {
      edges.push({ from: g.from, to: g.to, label: `γ(R${g.readRow}=${g.expectedPlanarSymbol}→${g.writeOutput})`, type: 'step' });
    }
    for (const e of automaton.eta) {
      const stepStr = e.step.map(s => s.count > 1 ? `${s.symbol}×${s.count}` : s.symbol).join(',');
      edges.push({ from: e.from, to: e.to, label: `η(⟨|${stepStr}|⟩,${e.move})`, type: 'step' });
    }
  } else {
    // It's a StepAutomaton
    // Sequential transitions
    for (const [key, targets] of automaton.delta) {
      const [from, symbol] = key.split('::');
      for (const to of targets) {
        edges.push({ from, to, label: symbol, type: 'sequential' });
      }
    }

    // Step transitions
    for (const g of automaton.gamma) {
      const inner = g.step.map(({ symbol, count }) =>
        count > 1 ? `${symbol}×${count}` : symbol
      ).join(',');
      const label = `⟨|${inner}|⟩`;
      for (const to of g.to) {
        edges.push({ from: g.from, to, label, type: 'step' });
      }
    }
  }

  // Build a map id → node for simulation
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  // Merge multi-edges between same pair to avoid overlap
  const edgeKey = e => [e.from, e.to].join('→');
  const edgeGroups = new Map();
  for (const e of edges) {
    const k = edgeKey(e);
    if (!edgeGroups.has(k)) edgeGroups.set(k, []);
    edgeGroups.get(k).push(e);
  }

  // ── D3 force simulation ───────────────────────────────────────────────
  if (_sim) _sim.stop();

  // Merge sequential and step edges with the same from→to by combining labels
  const flatEdges = [];
  for (const [, group] of edgeGroups) {
    // For each pair (from, to), we create one edge object per distinct label
    for (const e of group) {
      flatEdges.push({
        source: nodeMap.get(e.from),
        target: nodeMap.get(e.to),
        label: e.label,
        type: e.type
      });
    }
  }

  _sim = d3.forceSimulation(nodes)
    .force('link', d3.forceLink(flatEdges)
      .id(d => d.id)
      .distance(130))
    .force('charge', d3.forceManyBody().strength(-400))
    .force('center', d3.forceCenter(_width / 2, _height / 2))
    .force('collision', d3.forceCollide(50));

  // ── Render links ──────────────────────────────────────────────────────
  _linkGroup.selectAll('*').remove();
  _labelGroup.selectAll('*').remove();
  _nodeGroup.selectAll('*').remove();

  // EDGES
  const link = _linkGroup.selectAll('path')
    .data(flatEdges)
    .join('path')
    .attr('fill', 'none')
    .attr('stroke', d => d.type === 'step' ? PALETTE.edgeStep : PALETTE.edgeSeq)
    .attr('stroke-width', 2)
    .attr('marker-end', d => `url(#${d.type === 'step' ? 'arrow-step' : 'arrow-seq'})`);

  // EDGE LABELS
  const edgeLabel = _labelGroup.selectAll('text.edge-label')
    .data(flatEdges)
    .join('text')
    .attr('class', 'edge-label')
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', 11)
    .attr('fill', PALETTE.edgeLabel)
    .text(d => d.label);

  // NODES
  const node = _nodeGroup.selectAll('g.node')
    .data(nodes, d => d.id)
    .join('g')
    .attr('class', 'node')
    .call(d3.drag()
      .on('start', (event, d) => { if (!event.active) _sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on('drag',  (event, d) => { d.fx = event.x; d.fy = event.y; })
      .on('end',   (event, d) => { if (!event.active) _sim.alphaTarget(0); })
    );

  // Outer ring for accepting states
  node.append('circle')
    .attr('r', 30)
    .attr('fill', 'none')
    .attr('stroke', d => d.isAccepting ? PALETTE.nodeAccept : 'transparent')
    .attr('stroke-width', 2.5)
    .attr('stroke-dasharray', d => d.isAccepting ? '0' : '0');

  // Main node circle
  node.append('circle')
    .attr('r', 24)
    .attr('fill', d => {
      if (activeStates.has(d.id)) return PALETTE.nodeActive;
      if (d.isStart && d.isAccepting) return PALETTE.nodeStartAccept;
      if (d.isAccepting) return PALETTE.nodeAccept;
      if (d.isStart)    return PALETTE.nodeStart;
      return PALETTE.node;
    })
    .attr('stroke', d => activeStates.has(d.id) ? PALETTE.nodeActive : PALETTE.nodeStroke)
    .attr('stroke-width', d => activeStates.has(d.id) ? 3 : 1.5);

  // Start arrow indicator
  node.filter(d => d.isStart)
    .append('text')
    .attr('x', -38)
    .attr('y', 4)
    .attr('fill', PALETTE.nodeStart)
    .attr('font-size', 18)
    .text('▶');

  // State label on node
  node.append('text')
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-size', 13)
    .attr('font-family', 'monospace')
    .attr('fill', PALETTE.text)
    .text(d => d.id);

  // Accepting marker
  node.filter(d => d.isAccepting)
    .append('text')
    .attr('x', 18)
    .attr('y', -18)
    .attr('font-size', 11)
    .attr('fill', PALETTE.nodeAccept)
    .text('✓');

  // Pulse animation for active nodes
  node.filter(d => activeStates.has(d.id))
    .append('circle')
    .attr('r', 24)
    .attr('fill', 'none')
    .attr('stroke', PALETTE.nodeActive)
    .attr('stroke-width', 2)
    .attr('opacity', 0.8)
    .attr('class', 'pulse-ring');

  // ── Tick function ─────────────────────────────────────────────────────
  _sim.on('tick', () => {
    link.attr('d', d => linkPath(d, flatEdges));
    edgeLabel.attr('transform', d => {
      const mx = (d.source.x + d.target.x) / 2;
      const my = (d.source.y + d.target.y) / 2;
      return `translate(${mx}, ${my})`;
    });
    node.attr('transform', d => `translate(${d.x}, ${d.y})`);
  });
}

/** Compute SVG path for an edge, with curvature for parallel edges */
function linkPath (d, allEdges) {
  const sx = d.source.x, sy = d.source.y;
  const tx = d.target.x, ty = d.target.y;

  // Self-loop
  if (d.source.id === d.target.id) {
    const r = 40;
    return `M${sx},${sy - 24} C${sx + 60},${sy - 80} ${sx - 60},${sy - 80} ${sx},${sy - 24}`;
  }

  // Check for reverse edge (bidirectional)
  const hasReverse = allEdges.some(e =>
    e !== d && e.source.id === d.target.id && e.target.id === d.source.id
  );

  if (hasReverse) {
    const dx = tx - sx, dy = ty - sy;
    const len = Math.sqrt(dx * dx + dy * dy);
    const ux = -dy / len, uy = dx / len;
    const offset = 30;
    const mx = (sx + tx) / 2 + ux * offset;
    const my = (sy + ty) / 2 + uy * offset;
    return `M${sx},${sy} Q${mx},${my} ${tx},${ty}`;
  }

  return `M${sx},${sy} L${tx},${ty}`;
}

/**
 * Highlight the currently active states without full re-render.
 * @param {Set<string>} activeStates
 */
export function highlightStates (activeStates) {
  if (!_nodeGroup) return;
  _currentHighlight = activeStates;
  _nodeGroup.selectAll('g.node').select('circle:nth-child(2)')
    .attr('fill', d => {
      if (activeStates.has(d.id)) return PALETTE.nodeActive;
      if (d.isStart && d.isAccepting) return PALETTE.nodeStartAccept;
      if (d.isAccepting) return PALETTE.nodeAccept;
      if (d.isStart)    return PALETTE.nodeStart;
      return PALETTE.node;
    })
    .attr('stroke', d => activeStates.has(d.id) ? PALETTE.nodeActive : PALETTE.nodeStroke)
    .attr('stroke-width', d => activeStates.has(d.id) ? 3 : 1.5);
}
