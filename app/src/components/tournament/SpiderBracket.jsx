import { playerInitials } from '../../lib/initials';
import { useMemo, useRef, useState } from 'react';
import { Download, Minus, Plus, Trophy } from 'lucide-react';
import DoubleEliminationBracket from './DoubleEliminationBracket';
import { Button } from '../ui/Button';

// Single-elimination tree drawn as SVG. Rounds run left to right; each box shows the
// game number, both sides (name + team), per-game scores, status and court/time.
// The diagram scrolls inside its own container and never widens the page.

const MIN_BOX_WIDTH = 220;
const ROW_H = 30;
const HEAD_H = 18;
const BOX_H = HEAD_H + ROW_H * 2;
const COL_GAP = 56;
const ROW_GAP = 22;
const PAD = 16;
const MIN_CHAMPION_WIDTH = 200;

const manilaShort = value => value ? new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(value)) : '';

const clip = (text, max) => {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, Math.max(1, max - 1))}…` : value;
};

const statusLabel = match => match.status === 'live' ? 'Live'
  : match.status === 'bye' ? 'Bye'
    : match.status === 'completed' ? (match.outcomeType && match.outcomeType !== 'NORMAL' ? match.outcomeType.replace('_', ' ').toLowerCase() : 'Final')
      : 'Scheduled';

function layout(rounds, championWidth) {
  let nextX = PAD;
  const columns = rounds.map(round => {
    const width = round.matches.reduce((widest, match) => {
      const scoreWidth = (match.games?.length ?? 0) * 24;
      const nameWidth = Math.max(...match.sides.map(side => (side.label?.length ?? 0) * 8));
      return Math.max(widest, nameWidth + scoreWidth + 40);
    }, MIN_BOX_WIDTH);
    const column = { ...round, x: nextX, width, boxes: [] };
    nextX += width + COL_GAP;
    return column;
  });
  columns.forEach((column, roundIndex) => {
    column.matches.forEach((match, index) => {
      let y;
      if (roundIndex === 0) {
        y = PAD + index * (BOX_H + ROW_GAP);
      } else {
        const previous = columns[roundIndex - 1].boxes;
        const feeders = [previous[index * 2], previous[index * 2 + 1]].filter(Boolean);
        y = feeders.length ? feeders.reduce((sum, item) => sum + item.y, 0) / feeders.length : PAD + index * (BOX_H + ROW_GAP);
      }
      column.boxes.push({ match, x: column.x, width: column.width, y });
    });
  });
  const firstCount = columns[0]?.matches.length ?? 1;
  const height = PAD * 2 + firstCount * BOX_H + Math.max(0, firstCount - 1) * ROW_GAP;
  const width = nextX + championWidth + PAD;
  return { columns, width, height };
}

function SideRow({ side, games, index, y, x, width, mineHighlight }) {
  const rowY = y + HEAD_H + index * ROW_H;
  const scores = games.map(game => (index === 0 ? game.a : game.b));
  const name = side.bye ? 'BYE' : side.label ?? 'TBD';
  const full = side.team && side.team !== 'None' ? `${name} · ${side.team}` : name;
  const scoreWidth = scores.length * 24;
  const initials = side.name ? playerInitials(side.name) : '';
  const textX = x + (initials ? 31 : 8);
  const maxChars = Math.floor((width - (textX - x) - 8 - scoreWidth) / 7);
  return (
    <g>
      <title>{full}</title>
      {side.mine && mineHighlight && <rect x={x + 1} y={rowY} width={width - 2} height={ROW_H} className="fill-brand-accent/10" />}
      {initials && <g aria-hidden="true"><circle cx={x + 17} cy={rowY + 15} r={10} className="fill-muted" />
        <text x={x + 17} y={rowY + 18} textAnchor="middle" className="fill-foreground text-[8px]">{initials}</text></g>}
      <text x={textX} y={rowY + (side.team && side.team !== 'None' ? 13 : 19)}
        className={`text-[12px] ${side.placeholder || side.bye ? 'fill-muted-foreground italic' : 'fill-foreground'} ${side.winner ? 'font-semibold' : ''}`}>
        {name}
      </text>
      {side.team && side.team !== 'None' && (
        <text x={textX} y={rowY + 26} className="fill-muted-foreground text-[10px]">{clip(side.team, maxChars + 3)}</text>
      )}
      {scores.map((score, scoreIndex) => (
        <text key={scoreIndex} x={x + width - 8 - (scores.length - 1 - scoreIndex) * 24} y={rowY + 19} textAnchor="end"
          className={`text-[12px] tabular-nums ${side.winner ? 'fill-foreground font-semibold' : 'fill-muted-foreground'}`}>
          {score}
        </text>
      ))}
    </g>
  );
}

function MatchBox({ box, onSelect, mineHighlight }) {
  const { match, x, y, width } = box;
  const header = [
    match.gameNumber ? `G${match.gameNumber}` : null,
    statusLabel(match),
    match.court,
    match.scheduledAt ? manilaShort(match.scheduledAt) : null,
  ].filter(Boolean).join(' · ');
  const mine = match.sides.some(side => side.mine);
  return (
    <g role="button" tabIndex={0} aria-label={`${header}: ${match.sides.map(side => side.label).join(' vs ')}`}
      className="cursor-pointer focus:outline-none" onClick={() => onSelect?.(match)}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect?.(match); } }}>
      <text x={x + 2} y={y + 12} className={`text-[10px] font-medium ${match.status === 'live' ? 'fill-destructive' : 'fill-muted-foreground'}`}>
        <title>{header}</title>{clip(header, 36)}
      </text>
      <rect x={x} y={y + HEAD_H} width={width} height={ROW_H * 2} rx={8}
        className={`fill-card ${mine && mineHighlight ? 'stroke-brand-accent' : match.status === 'live' ? 'stroke-destructive' : 'stroke-border'}`}
        strokeWidth={mine && mineHighlight ? 2 : 1} />
      <line x1={x} x2={x + width} y1={y + HEAD_H + ROW_H} y2={y + HEAD_H + ROW_H} className="stroke-border" />
      {match.sides.map((side, index) => (
        <SideRow key={index} side={side} games={match.games ?? []} index={index} x={x} y={y} width={width} mineHighlight={mineHighlight} />
      ))}
    </g>
  );
}

/** Inline computed colours so the downloaded PNG matches the theme on screen. */
function inlineStyles(source, target) {
  const computed = window.getComputedStyle(source);
  for (const property of ['fill', 'stroke', 'stroke-width', 'font-size', 'font-weight', 'font-style', 'font-family', 'opacity']) {
    target.style.setProperty(property, computed.getPropertyValue(property));
  }
  [...source.children].forEach((child, index) => inlineStyles(child, target.children[index]));
}

/** Knockout draw: double-elimination rounds (tagged with `bracket`) get the winners/losers view, others the tree. */
export default function SpiderBracket(props) {
  return props.rounds?.some(round => round.bracket)
    ? <DoubleEliminationBracket rounds={props.rounds} champion={props.champion} onSelect={props.onSelect} />
    : <KnockoutTree {...props} />;
}

function KnockoutTree({ rounds = [], champion = null, onSelect, title = 'bracket', mineHighlight = true }) {
  const svgRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const championLabel = champion ? `${champion.name}${champion.team && champion.team !== 'None' ? ` · ${champion.team}` : ''}` : 'Champion';
  const championWidth = Math.max(MIN_CHAMPION_WIDTH, championLabel.length * 8 + 8);
  const { columns, width, height } = useMemo(() => layout(rounds, championWidth), [rounds, championWidth]);

  if (!rounds.length) return <p className="text-sm text-muted-foreground">No knockout stage in this category.</p>;
  const final = columns.at(-1)?.boxes[0];

  async function download() {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true);
    inlineStyles(svg, clone);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const background = window.getComputedStyle(document.body).backgroundColor || '#ffffff';
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext('2d');
      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement('a');
      link.download = `${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'bracket'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <Button type="button" size="icon-sm" variant="outline" aria-label="Zoom out" onClick={() => setZoom(value => Math.max(0.5, +(value - 0.25).toFixed(2)))}><Minus size={14} /></Button>
          <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
          <Button type="button" size="icon-sm" variant="outline" aria-label="Zoom in" onClick={() => setZoom(value => Math.min(2, +(value + 0.25).toFixed(2)))}><Plus size={14} /></Button>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={download}><Download size={14} /> Download as image</Button>
      </div>
      <div className="max-h-[70vh] w-full min-w-0 overflow-auto rounded-[8px] border border-border bg-background [touch-action:pan-x_pan-y_pinch-zoom]">
        <svg ref={svgRef} width={width * zoom} height={height * zoom} viewBox={`0 0 ${width} ${height}`} role="img"
          aria-label="Knockout bracket" className="block font-sans">
          {columns.map((column, roundIndex) => roundIndex > 0 && column.boxes.map((box, index) => {
            const feeders = [columns[roundIndex - 1].boxes[index * 2], columns[roundIndex - 1].boxes[index * 2 + 1]].filter(Boolean);
            return feeders.map((feeder, feederIndex) => {
              const fromX = feeder.x + feeder.width;
              const fromY = feeder.y + HEAD_H + ROW_H;
              const toX = box.x;
              const toY = box.y + HEAD_H + ROW_H * (feederIndex === 0 ? 0.5 : 1.5);
              const midX = fromX + COL_GAP / 2;
              return <path key={`${box.match.id}-${feederIndex}`} d={`M${fromX},${fromY} H${midX} V${toY} H${toX}`} fill="none" className="stroke-border" strokeWidth={1.5} />;
            });
          }))}
          {columns.map(column => (
            <g key={column.roundNo}>
              <text x={column.x + 2} y={PAD - 4} className="fill-muted-foreground text-[10px] font-semibold uppercase">{column.name}</text>
              {column.boxes.map(box => <MatchBox key={box.match.id} box={box} onSelect={onSelect} mineHighlight={mineHighlight} />)}
            </g>
          ))}
          {final && (() => {
            const fromX = final.x + final.width;
            const lineY = final.y + HEAD_H + ROW_H;
            return (
              <g>
                <path d={`M${fromX},${lineY} H${fromX + COL_GAP}`} className="stroke-brand-accent" strokeWidth={2} />
                <line x1={fromX + COL_GAP} x2={fromX + COL_GAP + championWidth - 8} y1={lineY} y2={lineY} className="stroke-brand-accent" strokeWidth={2} />
                <text x={fromX + COL_GAP} y={lineY - 8} className={`text-[12px] ${champion ? 'fill-foreground font-semibold' : 'fill-muted-foreground italic'}`}>
                  {championLabel}
                </text>
                <text x={fromX + COL_GAP} y={lineY + 16} className="fill-muted-foreground text-[10px] uppercase">Champion</text>
              </g>
            );
          })()}
        </svg>
      </div>
      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Trophy size={12} /> Tap a match for details. Placeholders update automatically when a bracket is final.</p>
    </div>
  );
}
