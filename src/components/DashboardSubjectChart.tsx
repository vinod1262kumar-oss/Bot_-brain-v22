import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface SubjectActivityDatum {
  subject: string;
  count: number;
}

const CHART_COLORS = ['#D97706', '#2563EB', '#E11D48', '#15803D', '#9333EA', '#0D9488'];

export function DashboardSubjectChart({data}: {data: SubjectActivityDatum[]}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{top: 8, right: 8, left: -24, bottom: 0}}>
        <XAxis
          dataKey="subject"
          tick={{fill: '#5C5851', fontSize: 11, fontWeight: 700}}
          tickLine={false}
          axisLine={{stroke: '#1E1D1B', strokeWidth: 1.5}}
          tickFormatter={(val: string) => (val.length > 9 ? `${val.slice(0, 8)}…` : val)}
        />
        <YAxis
          allowDecimals={false}
          tick={{fill: '#5C5851', fontSize: 11, fontWeight: 700}}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          cursor={{fill: '#FFF4D6'}}
          contentStyle={{
            border: '1.5px solid #1E1D1B',
            borderRadius: '12px',
            fontSize: '12px',
            fontWeight: 700,
          }}
        />
        <Bar dataKey="count" radius={[8, 8, 0, 0]} stroke="#1E1D1B" strokeWidth={1.5}>
          {data.map((_, idx) => (
            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
