import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface Datum {
  label: string;
  count: number;
  color: string;
}

const axisText = { fill: 'var(--color-ink-muted)', fontSize: 13 };
const valueText = { fill: 'var(--color-ink)', fontSize: 13, fontWeight: 600 };

/** Reads the same numbers to a screen reader that the bars show. */
function DataTable({ caption, data }: { caption: string; data: Datum[] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <tbody>
        {data.map(({ label, count }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ChartTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: readonly { payload?: Datum }[];
  total: number;
}) {
  const datum = payload?.[0]?.payload;
  if (!active || !datum) return null;
  const share = total > 0 ? Math.round((datum.count / total) * 100) : 0;
  return (
    <div className="border-line bg-surface rounded-control shadow-float border px-3 py-2">
      <p className="font-medium">{datum.label}</p>
      <p className="text-ink-muted">
        {datum.count} {datum.count === 1 ? 'ticket' : 'tickets'}, {share}% of all
      </p>
    </div>
  );
}

export function CountChart({
  caption,
  data,
  direction,
}: {
  caption: string;
  data: Datum[];
  direction: 'columns' | 'bars';
}) {
  const total = data.reduce((sum, { count }) => sum + count, 0);
  const columns = direction === 'columns';
  const shared = { tickLine: false, axisLine: false, tick: axisText };
  return (
    <>
      <div aria-hidden className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout={columns ? 'horizontal' : 'vertical'}
            margin={columns ? { top: 20, right: 8, left: -24 } : { right: 32, left: 8 }}
          >
            {columns && <CartesianGrid vertical={false} stroke="var(--color-line)" />}
            {columns ? (
              <>
                <XAxis dataKey="label" {...shared} interval={0} />
                <YAxis allowDecimals={false} {...shared} />
              </>
            ) : (
              <>
                <XAxis type="number" hide domain={[0, 'dataMax']} />
                <YAxis type="category" dataKey="label" width={64} {...shared} />
              </>
            )}
            <Tooltip
              cursor={{ fill: 'var(--color-canvas)' }}
              content={<ChartTooltip total={total} />}
            />
            <Bar
              dataKey="count"
              maxBarSize={columns ? 24 : 20}
              radius={columns ? [4, 4, 0, 0] : [0, 4, 4, 0]}
              isAnimationActive={false}
            >
              {data.map(({ label, color }) => (
                <Cell key={label} fill={color} />
              ))}
              <LabelList dataKey="count" position={columns ? 'top' : 'right'} style={valueText} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable caption={caption} data={data} />
    </>
  );
}
