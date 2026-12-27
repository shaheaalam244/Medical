'use client';

import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

export interface DonutDatum {
  name: string;
  value: number;
  color: string;
  filter: string;
}

export function StockOverviewDonut({
  chartData,
  chartTotal,
  onSelectFilter,
}: {
  chartData: DonutDatum[];
  chartTotal: number;
  onSelectFilter: (filter: string) => void;
}) {
  const displayData =
    chartTotal > 0
      ? chartData
      : [{ name: 'Empty', value: 1, color: '#E2E8E5', filter: 'all' }];

  return (
    <div className="relative h-[175px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={displayData}
            dataKey="value"
            innerRadius={52}
            outerRadius={76}
            paddingAngle={chartTotal > 0 ? 2 : 0}
            onClick={(entry: { filter?: string }) => {
              if (entry?.filter && chartTotal > 0) {
                onSelectFilter(entry.filter);
              }
            }}
            className="cursor-pointer outline-none"
          >
            {displayData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          {chartTotal > 0 && <Tooltip />}
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-xl font-bold text-[#172B29] tabular-nums">{chartTotal}</span>
        <span className="text-[10px] font-medium text-[#657572] uppercase tracking-wide">
          Tracked
        </span>
      </div>
    </div>
  );
}
