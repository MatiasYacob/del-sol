// #==========# SVG NATIVO: PROPORCIONES VISUALES E IMPORTES EXACTOS EN TEXTO #==========#
import type { ReportChart } from "./api";
import { reportValue } from "./ReportDetail";
const colors = ["#9b3c35", "#416c60", "#b47b20", "#536c98", "#805d86"];
// Los niveles de stock mantienen su color aunque cambie el orden del resultado.
const stockColors: Record<string, string> = {
  Disponible: "#416c60",
  Agotado: "#9b3c35",
  "Bajo mínimo": "#b47b20",
};
const pointColor = (label: string, index: number) =>
  stockColors[label] ?? colors[index % colors.length];
const scaled = (value: string, money: boolean) => {
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace("-", "").split(".");
  const n =
    BigInt(whole) * (money ? 100n : 1n) +
    (money ? BigInt(fraction.padEnd(2, "0")) : 0n);
  return negative ? -n : n;
};
const ratio = (n: bigint, total: bigint) =>
  total === 0n ? 0 : Number((n * 1000000n) / total) / 1000000;
function Chart({ chart }: { chart: ReportChart }) {
  const values = chart.points.map((p) =>
    scaled(p.value, chart.unit === "money"),
  );
  const max = values.reduce((a, b) => (a > b ? a : b), 0n);
  const min = values.reduce((a, b) => (a < b ? a : b), 0n);
  const total = values.reduce((a, b) => a + b, 0n);
  const display = (value: string) => reportValue(value, chart.unit);
  const y = (n: bigint) => 170 - ratio(n - min, max - min) * 140;
  const x = (i: number) =>
    30 +
    (chart.points.length === 1 ? 220 : (i * 440) / (chart.points.length - 1));
  let offset = 0;
  return (
    <figure className="report-chart">
      <figcaption>{chart.title}</figcaption>
      {chart.kind === "donut" ? (
        <>
          {total > 0n && values.every((v) => v >= 0n) ? (
            <svg
              viewBox="0 0 200 200"
              role="img"
              aria-label={chart.title}
              className="report-donut"
            >
              {chart.points.map((p, i) => {
                const length = ratio(values[i], total) * 100;
                const start = offset;
                offset += length;
                return (
                  <circle
                    key={p.label}
                    cx="100"
                    cy="100"
                    r="70"
                    fill="none"
                    stroke={pointColor(p.label, i)}
                    strokeWidth="30"
                    pathLength="100"
                    strokeDasharray={`${length} ${100 - length}`}
                    strokeDashoffset={-start}
                    transform="rotate(-90 100 100)"
                  >
                    <title>
                      {p.label}: {display(p.value)}
                    </title>
                  </circle>
                );
              })}
            </svg>
          ) : (
            <p>Sin valores positivos para representar proporciones.</p>
          )}
          <ul className="report-chart-legend">
            {chart.points.map((p, i) => (
              <li key={p.label}>
                <span
                  style={{ background: pointColor(p.label, i) }}
                  aria-hidden="true"
                />
                {p.label}: <strong>{display(p.value)}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : chart.kind === "bar" ? (
        <div className="report-bars">
          {chart.points.map((p, i) => (
            <div key={p.label + i} className="report-bar-row">
              <span title={p.label}>{p.label}</span>
              <div className="report-bar-track" aria-hidden="true">
                <div
                  style={{
                    width: `${Math.abs(ratio(values[i], max > -min ? max : -min)) * 100}%`,
                    background: values[i] < 0n ? colors[0] : colors[1],
                  }}
                />
              </div>
              <strong>{display(p.value)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <>
          <svg
            viewBox="0 0 500 210"
            role="img"
            aria-label={chart.title}
            className="report-line"
          >
            <line x1="30" y1={y(0n)} x2="470" y2={y(0n)} stroke="#999" />
            <polyline
              points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
              fill="none"
              stroke={colors[1]}
              strokeWidth="2"
            />
            {values.length <= 60 &&
              values.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={colors[1]}>
                  <title>
                    {chart.points[i].label}: {display(chart.points[i].value)}
                  </title>
                </circle>
              ))}
            <text x="30" y="15">
              {display(
                chart.unit === "money"
                  ? max < 0n
                    ? "0.00"
                    : (chart.points[values.indexOf(max)]?.value ?? "0.00")
                  : String(max),
              )}
            </text>
            <text x="30" y="200">
              {chart.points[0]?.label}
            </text>
            <text x="470" y="200" textAnchor="end">
              {chart.points.at(-1)?.label}
            </text>
          </svg>
          <p>
            Une días con actividad; los días sin movimientos no se incluyen.
          </p>
          <details className="report-chart-values">
            <summary>Ver valores diarios</summary>
            <ul>
              {chart.points.map((p) => (
                <li key={p.label}>
                  {p.label}: <strong>{display(p.value)}</strong>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </figure>
  );
}
export function ReportCharts({ charts }: { charts: ReportChart[] }) {
  if (!charts?.length)
    return <p>No hay datos para graficar con estos filtros.</p>;
  return (
    <div className="report-charts">
      {charts.map((c) => (
        <Chart key={c.title} chart={c} />
      ))}
    </div>
  );
}
