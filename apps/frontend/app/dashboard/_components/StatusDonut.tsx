export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface StatusDonutProps {
  segments: DonutSegment[];
  total: number;
}

const SIZE = 172;
const CENTER = SIZE / 2;
const STROKE = 25;
const RADIUS = (SIZE - STROKE) / 2 - 2;
const GAP = 1.2;

export function StatusDonut({ segments, total }: StatusDonutProps) {
  const percents = segments.map((segment) =>
    total > 0 ? (segment.value / total) * 100 : 0,
  );
  const arcs = segments.map((segment, index) => {
    const percent = percents[index];
    const offset = -percents
      .slice(0, index)
      .reduce((sum, value) => sum + value, 0);
    return {
      segment,
      percent,
      offset,
      length: Math.max(percent - GAP, 0.6),
    };
  });

  return (
    <svg
      className="hr-donut-svg"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`Candidate status: ${segments
        .map((segment) => `${segment.label} ${segment.value}`)
        .join(", ")}`}
    >
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        fill="none"
        stroke="#f0f2f5"
        strokeWidth={STROKE}
      />
      {arcs.map(({ segment, percent, offset, length }) => {
        if (percent <= 0 || segment.value <= 0) return null;
        return (
          <circle
            key={segment.label}
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke={segment.color}
            strokeWidth={STROKE}
            pathLength={100}
            strokeDasharray={`${length.toFixed(2)} ${(100 - length).toFixed(2)}`}
            strokeDashoffset={offset.toFixed(2)}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
          />
        );
      })}
      <text
        className="hr-svg-text"
        x={CENTER}
        y={CENTER + 2}
        textAnchor="middle"
        fontSize="29"
        fontWeight="710"
        fill="#0f1a12"
      >
        {total.toLocaleString()}
      </text>
      <text
        className="hr-svg-text"
        x={CENTER}
        y={CENTER + 23}
        textAnchor="middle"
        fontSize="12.5"
        fontWeight="520"
        fill="#6f7d72"
      >
        Total
      </text>
    </svg>
  );
}
