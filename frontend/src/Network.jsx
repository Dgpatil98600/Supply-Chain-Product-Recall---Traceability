// A small axonometric drawing. All surfaces share the same projection.
const point = (x, y, z) => [360 + x - y, 64 + (x + y) / 2 - z]
const tiles = ['#277661', '#155949', '#0b493f']
const white = ['#f5fff8', '#c0e3d8', '#86bfb0']
const mint = ['#a7f4cc', '#67d4aa', '#389f80']
const dark = ['#24695e', '#11473f', '#103d38']
const gold = ['#ffda91', '#f9ae52', '#de7d33']
const run = (n, draw) => Array.from({ length: n }, (_, i) => draw(i))

function Box({ x, y, z = 0, w, d, h, c = white }) {
  const a = point(x, y, z + h),
    b = point(x + w, y, z + h),
    e = point(x, y + d, z + h),
    f = point(x + w, y + d, z + h)
  const bottom = point(x + w, y + d, z)
  return (
    <g strokeWidth=".6" strokeLinejoin="round">
      <polygon points={[e, f, bottom, point(x, y + d, z)].join(' ')} fill={c[1]} stroke={c[1]} />
      <polygon points={[f, b, point(x + w, y, z), bottom].join(' ')} fill={c[2]} stroke={c[2]} />
      <polygon points={[a, b, f, e].join(' ')} fill={c[0]} stroke={c[0]} />
    </g>
  )
}
function Parcel({ x, y, z = 0 }) {
  return (
    <g>
      <Box x={x} y={y} z={z} w={15} d={15} h={15} c={gold} />
      <Box x={x + 6} y={y} z={z + 8} w={3} d={15.5} h={7.3} c={white} />
    </g>
  )
}
function Tree({ x, y, h = 30 }) {
  return (
    <g>
      <Box x={x} y={y} w={3} d={3} h={13} c={dark} />
      {[0, 1, 2].map((i) => (
        <Box
          key={i}
          x={x - 7 + i * 2}
          y={y - 7 + i * 2}
          z={9 + (i * h) / 4}
          h={h / 2}
          w={17 - i * 4}
          d={17 - i * 4}
          c={i === 2 ? mint : ['#55c997', '#34a683', '#198263']}
        />
      ))}
    </g>
  )
}
function Base({ x, y, w, d }) {
  return (
    <g>
      <Box x={x} y={y} z={-12} w={w} d={d} h={11} c={tiles} />
      <Box x={x} y={y} z={-3} w={w} d={d} h={3} c={['#41967e', '#7ed9af', '#53b293']} />
    </g>
  )
}
function Truck() {
  return (
    <g transform="translate(296 248)">
      <path d="M-51 4 12 36 54 15 -9 -17Z" fill="#042d26" opacity=".5" />
      <Box x={-215} y={145} z={35} w={52} d={27} h={29} />
      <Box x={-163} y={145} z={35} w={21} d={27} h={23} c={mint} />
      <Box x={-161} y={146} z={45} w={19} d={26.5} h={10} c={dark} />
      <Box x={-150} y={145} z={35} w={12} d={27} h={10} c={mint} />
      {[-201, -188, -152].map((x) => (
        <g key={x} transform={'translate(' + point(x, 173, 36) + ') skewY(22)'}>
          <ellipse rx="6" ry="7" fill="#052e29" />
          <ellipse rx="3" ry="3.5" fill="#9adbc1" />
        </g>
      ))}
    </g>
  )
}
function Pin({ x, y }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <circle r="20" fill="#6effbe" opacity=".12" />
      <circle r="12" fill="#94f6c4" />
      <path d="m-5 0 3 3 7-7" stroke="#074439" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M0 13V32" stroke="#98f3c7" strokeDasharray="3 3" strokeWidth="1.5" />
    </g>
  )
}
export default function Network() {
  return (
    <svg className="network" viewBox="0 -15 720 465" aria-hidden="true">
      <g stroke="#61d8a2" strokeWidth=".7" opacity=".13" fill="none">
        {run(28, (i) => (
          <path key={i} d={'M-50 ' + (i * 24 - 360) + 'l840 420M-50 ' + (i * 24 + 40) + 'l840 -420'} />
        ))}
      </g>
      <path
        d="M185 215l126-63q14-7 28 0l59 30q12 6 24 0l95-48M144 204l323 161q14 7 28 0l127-64q13-6 0-13l-93-46"
        fill="none"
        stroke="#8af4bf"
        strokeWidth="3"
        strokeDasharray="6 8"
        strokeLinecap="round"
      />
      <Base x={-42} y={92} w={149} d={132} />
      <Tree x={-31} y={126} h={40} />
      <Tree x={-26} y={151} />
      {[0, 1].map((i) => (
        <g key={i}>
          <Box x={-12 + i * 30} y={106} w={17} d={17} h={87 + i * 10} c={white} />
          <Box x={-12 + i * 30} y={106} z={72 + i * 10} w={17} d={17} h={8} c={gold} />
          <Box x={-12 + i * 30} y={106} z={88 + i * 10} w={17} d={17} h={3} c={dark} />
        </g>
      ))}
      <Box x={-15} y={131} w={104} d={61} h={51} />
      {run(3, (i) => (
        <g key={i}>
          <Box x={-17 + i * 35} y={129} z={51} w={35} d={65} h={10} c={dark} />
          <Box x={-17 + i * 35} y={129} z={61} w={35} d={65} h={3} c={mint} />
          <Box x={-9 + i * 35} y={192} z={32} w={23} d={1} h={10} c={dark} />
          <Box x={-9 + i * 35} y={192} w={23} d={1} h={23} c={tiles} />
        </g>
      ))}
      <Tree x={-27} y={202} />
      <Parcel x={35} y={200} />
      <Parcel x={56} y={200} />
      <Parcel x={35} y={200} z={15} />
      <Pin x={210} y={28} />
      <Base x={168} y={-17} w={139} d={123} />
      <Tree x={181} y={8} h={35} />
      <Box x={193} y={-2} w={93} d={69} h={56} c={white} />
      <Box x={190} y={-5} z={56} w={99} d={75} h={5} c={mint} />
      {run(6, (i) => (
        <Box key={i} x={197 + i * 15} y={-3} z={61} w={2} d={71} h={1} />
      ))}
      {run(3, (i) => (
        <g key={i}>
          <Box x={199 + i * 29} y={67} w={22} d={1} h={30} c={dark} />
          <Box x={198 + i * 29} y={67} z={30} w={24} d={3} h={3} c={gold} />
          <Box x={199 + i * 29} y={67} z={40} w={22} d={1} h={7} c={tiles} />
        </g>
      ))}
      <Tree x={295} y={37} h={36} />
      <Tree x={296} y={60} />
      <Parcel x={234} y={74} />
      <Parcel x={253} y={74} />
      <Parcel x={253} y={74} z={15} />
      <Pin x={568} y={47} />
      <Truck />
      <Base x={269} y={209} w={122} d={99} />
      <Tree x={281} y={246} h={38} />
      <Box x={296} y={222} w={77} d={52} h={46} />
      <Box x={293} y={219} z={46} w={83} d={58} h={6} c={dark} />
      <Box x={301} y={274} w={20} d={1} h={31} c={dark} />
      <Box x={326} y={274} z={6} w={41} d={1} h={24} c={tiles} />
      {run(9, (i) => (
        <Box key={i} x={294 + i * 9} y={274} z={31} w={9} d={10} h={8} c={i % 2 ? white : gold} />
      ))}
      <Tree x={380} y={279} />
      <Parcel x={339} y={286} />
      <Parcel x={358} y={286} />
      <Pin x={447} y={244} />
      {[
        [344, 158],
        [593, 316],
        [214, 239],
      ].map(([x, y]) => (
        <g transform={'translate(' + x + ' ' + y + ')'} key={x}>
          <ellipse rx="12" ry="7" fill="#a5ffd2" opacity=".25" />
          <ellipse rx="6" ry="3.5" fill="#a5ffd2" />
        </g>
      ))}
    </svg>
  )
}
