"use client";

import { useEffect, useRef, useState } from "react";

interface PreboardingChartProps {
  current: number[];
  previous: number[];
}

const HEIGHT = 280;
const PAD = { left: 36, right: 50, top: 14, bottom: 28 };
const Y_MAX = 100;
const Y_TICKS = [0, 25, 50, 75, 100];
const LABELS = ["Week 1", "Week 2", "Week 3", "Week 4"];

export function PreboardingChart({ current, previous }: PreboardingChartProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [plotWidth, setPlotWidth] = useState(560);

  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;

    const observer = new ResizeObserver((entries) => {
      const nextWidth = Math.round(entries[0]?.contentRect.width ?? 0);
      if (nextWidth <= 0) return;
      setPlotWidth((previousWidth) =>
        Math.abs(previousWidth - Math.max(280, nextWidth)) > 1
          ? Math.max(280, nextWidth)
          : previousWidth,
      );
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = plotWidth;
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const baseY = PAD.top + plotH;

  const xAt = (index: number) => PAD.left + (plotW * index) / (LABELS.length - 1);
  const yAt = (value: number) => PAD.top + plotH * (1 - value / Y_MAX);

  const toPoints = (values: number[]) =>
    LABELS.map((_, index) => ({
      x: xAt(index),
      y: yAt(values[index] ?? 0),
    }));

  const previousPoints = toPoints(previous);
  const currentPoints = toPoints(current);

  const toPath = (points: { x: number; y: number }[]) =>
    points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
      .join(" ");

  const currentEnd = currentPoints[currentPoints.length - 1];
  const previousEnd = previousPoints[previousPoints.length - 1];
  const stackLabels = Math.abs(currentEnd.y - previousEnd.y) < 18;
  const currentLabel = `${Math.round(current[current.length - 1] ?? 0)}%`;
  const previousLabel = `${Math.round(previous[previous.length - 1] ?? 0)}%`;

  return (
    <div ref={boxRef} className="hr-chart-box">
      <svg
        className="hr-chart-svg"
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Preboarding progress over four weeks. Current period ${currentLabel}, previous period ${previousLabel}.`}
      >
        {/* horizontal grid + y-axis labels */}
        {Y_TICKS.map((tick) => {
          const y = yAt(tick);
          return (
            <g key={tick}>
              <line
                x1={PAD.left}
                y1={y}
                x2={width - PAD.right}
                y2={y}
                stroke="#e6ece3"
                strokeWidth="1"
              />
              <text
                className="hr-svg-text"
                x={PAD.left - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#7c8a7f"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* vertical guides + x-axis labels */}
        {LABELS.map((label, index) => {
          const x = xAt(index);
          return (
            <g key={label}>
              <line
                x1={x}
                y1={PAD.top}
                x2={x}
                y2={baseY}
                stroke="#eef2ec"
                strokeWidth="1"
              />
              <text
                className="hr-svg-text"
                x={x}
                y={HEIGHT - 6}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="520"
                fill="#4b5a50"
              >
                {label}
              </text>
            </g>
          );
        })}

        {/* previous period */}
        <path
          d={toPath(previousPoints)}
          fill="none"
          stroke="#a4cf88"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {previousPoints.map((point, index) => (
          <circle
            key={`prev-${index}`}
            cx={point.x}
            cy={point.y}
            r="4.2"
            fill="#a4cf88"
            stroke="#ffffff"
            strokeWidth="2"
          />
        ))}
        <text
          className="hr-svg-text"
          x={previousEnd.x + 12}
          y={previousEnd.y + 4.5 + (stackLabels ? 17 : 0)}
          fontSize="13.5"
          fontWeight="640"
          fill="#639f4d"
        >
          {previousLabel}
        </text>

        {/* current period */}
        <path
          d={toPath(currentPoints)}
          fill="none"
          stroke="#3f8f2f"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {currentPoints.map((point, index) => (
          <circle
            key={`curr-${index}`}
            cx={point.x}
            cy={point.y}
            r="4.5"
            fill="#3f8f2f"
            stroke="#ffffff"
            strokeWidth="2"
          />
        ))}
        <text
          className="hr-svg-text"
          x={currentEnd.x + 12}
          y={currentEnd.y + 4.5 - (stackLabels ? 2 : 0)}
          fontSize="13.5"
          fontWeight="690"
          fill="#2b6a21"
        >
          {currentLabel}
        </text>
      </svg>
    </div>
  );
}
