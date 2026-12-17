import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { FreelanceJob } from '../types';

interface PipelineDashboardProps {
  jobs: FreelanceJob[];
}

const STAGE_LABEL: Record<string, string> = {
  new: 'شکارشده',
  bidded: 'پیشنهاد شده',
  in_progress: 'در حال اجرا',
  ready: 'آماده تحویل',
  completed: 'تسویه شده',
};

export const PipelineDashboard: React.FC<PipelineDashboardProps> = ({ jobs }) => {
  const d3Container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = d3Container.current;
    if (!container) return;

    let rafId = 0;
    const draw = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const width = container.offsetWidth;
        if (!width || width < 100) {
          return;
        }

        d3.select(container).selectAll('*').remove();
        const height = 280;
        const svg = d3
          .select(container)
          .append('svg')
          .attr('width', '100%')
          .attr('height', height)
          .attr('viewBox', `0 0 ${width} ${height}`);

        const stages = ['new', 'bidded', 'in_progress', 'ready', 'completed'];
        const data = stages.map((status, idx) => ({
          status,
          label: STAGE_LABEL[status] || status,
          count: jobs.filter((j) => j.status === status).length,
          idx,
        }));

        const colors = ['#6366f1', '#8b5cf6', '#0ea5e9', '#10b981', '#059669'];

        const xScale = d3
          .scaleBand()
          .domain(stages)
          .range([48, width - 48])
          .padding(0.42);

        const yScale = d3
          .scaleLinear()
          .domain([0, Math.max(1, d3.max(data, (d) => d.count) || 1)])
          .range([height - 54, 42]);

        svg
          .selectAll('.bar')
          .data(data)
          .enter()
          .append('rect')
          .attr('class', 'bar')
          .attr('x', (d) => xScale(d.status) as number)
          .attr('width', xScale.bandwidth())
          .attr('rx', 6)
          .attr('y', height - 54)
          .attr('height', 0)
          .attr('fill', (d) => colors[d.idx % colors.length])
          .transition()
          .duration(650)
          .attr('y', (d) => yScale(d.count) as number)
          .attr('height', (d) => Math.max(2, (height - 54) - (yScale(d.count) as number)));

        svg
          .selectAll('.count-label')
          .data(data)
          .enter()
          .append('text')
          .attr('x', (d) => (xScale(d.status) as number) + xScale.bandwidth() / 2)
          .attr('y', (d) => (yScale(d.count) as number) - 10)
          .attr('text-anchor', 'middle')
          .attr('fill', 'currentColor')
          .attr('font-size', '12px')
          .attr('font-weight', '700')
          .text((d) => d.count.toLocaleString('fa-IR'));

        svg
          .selectAll('.axis-label')
          .data(data)
          .enter()
          .append('text')
          .attr('x', (d) => (xScale(d.status) as number) + xScale.bandwidth() / 2)
          .attr('y', height - 24)
          .attr('text-anchor', 'middle')
          .attr('fill', 'currentColor')
          .attr('opacity', 0.68)
          .attr('font-size', '11px')
          .attr('font-weight', '600')
          .text((d) => d.label);
      });
    };

    draw();

    const resizeObserver = new ResizeObserver(() => draw());
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [jobs]);

  return <div ref={d3Container} className="w-full text-[var(--text-primary)]" />;
};
