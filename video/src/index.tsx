import React, { type CSSProperties as Style } from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Img,
  Sequence,
  registerRoot,
  staticFile,
  useCurrentFrame,
} from "remotion";

const ink = "#0a1828",
  jade = "#00887c",
  blue = "#2663ed",
  amber = "#d96a06";
const cap = (v: number) => Math.max(0, Math.min(1, v));
const lin = (f: number, a: number, d: number) => cap((f - a) / d);
const pop = (f: number, a = 0, d = 18) => 1 - (1 - lin(f, a, d)) ** 4;
const smooth = (f: number, a: number, d: number) =>
  0.5 - 0.5 * Math.cos(Math.PI * lin(f, a, d));
const box = (
  left: number,
  top: number,
  width?: number,
  height?: number,
): Style => ({ position: "absolute", left, top, width, height });
const center: Style = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};
const enter = (f: number, a = 0, y = 70): Style => ({
  opacity: lin(f, a, 9),
  transform: "translateY(" + y * (1 - pop(f, a, 22)) + "px)",
});
const text = (size: number, color = ink): Style => ({
  fontSize: size,
  color,
  fontWeight: 700,
  letterSpacing: -size * 0.04,
  lineHeight: 1.22,
  whiteSpace: "nowrap",
});
const gradient: Style = {
  backgroundImage: "linear-gradient(110deg,#006e69 0%,#00a890 45%,#2872ed 95%)",
  WebkitBackgroundClip: "text",
  color: "transparent",
};
const panel: Style = {
  background: "#fff",
  border: "2px solid white",
  boxShadow: "0 40px 82px -26px #24518044,0 8px 22px #2a526816",
  borderRadius: 38,
  overflow: "hidden",
};
function Label({ children }: React.PropsWithChildren) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        fontSize: 25,
        color: jade,
        fontWeight: 700,
        letterSpacing: 4,
      }}
    >
      <div
        style={{ width: 40, height: 5, borderRadius: 4, background: jade }}
      />
      {children}
    </div>
  );
}
function Layer({ i, f }: { i: number; f: number }) {
  const v = pop(f, i * 6, 22),
    offset = (1 - v) * (i % 2 ? 340 : -340);
  return (
    <g
      opacity={v}
      transform={
        "translate(" + offset + " " + ((2 - i) * 56 - 230 * (1 - v)) + ")"
      }
    >
      <path
        d="M26 102 L176 26 Q200 14 224 26 L374 102 Q392 113 392 125 V147 Q392 158 374 168 L224 246 Q200 258 176 246 L26 168 Q8 158 8 147 V125 Q8 112 26 102"
        fill="url(#edge)"
      />
      <path
        d="M26 101 L176 24 Q200 12 224 24 L374 101 Q410 121 374 141 L224 218 Q200 230 176 218 L26 141 Q-10 121 26 101"
        fill="url(#slab)"
        stroke="#eaffff"
        strokeWidth="4"
      />
      <path
        d="M42 119 L195 42 Q200 40 205 42 L358 119"
        fill="none"
        stroke="white"
        opacity=".5"
        strokeWidth="2"
      />
      {i === 2 && (
        <path
          d="M212 54 L111 132 L184 132 L166 190 L286 104 L211 104 L240 54Z"
          fill="white"
        />
      )}
    </g>
  );
}
function Brand({ end = false }: { end?: boolean }) {
  const f = useCurrentFrame(),
    h = pop(f, 15, 22);
  return (
    <AbsoluteFill>
      {Array.from({ length: 9 }, (_, i) => (
        <div
          key={i}
          style={{
            ...box(
              960 - 540 - i * 91,
              510 - 225 - i * 44,
              1080 + i * 182,
              450 + i * 88,
            ),
            borderRadius: "50%",
            border: "2px solid #129fae",
            opacity: 0.23 * (1 - lin(f, i * 3, 39)),
            transform: "scale(" + pop(f, i * 2, 42) + ")",
          }}
        />
      ))}
      <div
        style={{
          ...box(760, 308 - (end ? 62 : 50) * h, 400, 390),
          transform: "scale(" + (1.2 - 0.35 * h + 0.00055 * f) + ")",
        }}
      >
        <svg
          viewBox="0 0 400 390"
          style={{
            overflow: "visible",
            filter: "drop-shadow(0 30px 23px #006b8850)",
          }}
        >
          <defs>
            <linearGradient id="slab" x2="1" y2=".6">
              <stop stopColor="#8afbea" />
              <stop offset=".5" stopColor="#00b59c" />
              <stop offset="1" stopColor="#00829a" />
            </linearGradient>
            <linearGradient id="edge">
              <stop stopColor="#008e88" />
              <stop offset=".46" stopColor="#0fd1b6" />
              <stop offset=".54" stopColor="#006884" />
              <stop offset="1" stopColor="#004a74" />
            </linearGradient>
          </defs>
          {[0, 1, 2].map((i) => (
            <Layer key={i} i={i} f={f} />
          ))}
        </svg>
      </div>
      <div
        style={{
          ...box(0, 613, 1920),
          textAlign: "center",
          ...enter(f, 15),
          ...text(125),
        }}
      >
        图屿
        <span
          style={{
            fontFamily: "Arial",
            letterSpacing: -5,
            marginLeft: 30,
            ...gradient,
          }}
        >
          DCIM
        </span>
      </div>
      <div
        style={{
          ...box(0, 811, 1920),
          textAlign: "center",
          ...text(48, "#405871"),
          letterSpacing: 5,
          ...enter(f, 28, 34),
        }}
      >
        {end ? "每条供电路径，都有据可查。" : "数据中心配电拓扑工作台"}
      </div>
    </AbsoluteFill>
  );
}
function Sheets() {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      {Array.from({ length: 6 }, (_, i) => {
        const v = pop(f, i * 3, 25);
        return (
          <div
            key={i}
            style={{
              ...box(885 + 32 * i, 203 + 12 * i, 859, 623),
              ...panel,
              borderRadius: 18,
              opacity: v,
              transform:
                "perspective(1900px) rotateY(-24deg) rotateZ(" +
                (-17 + 3.75 * i + (3 * f) / 90) +
                "deg) translateX(" +
                (1 - v) * 1200 +
                "px)",
            }}
          >
            <Img
              src={staticFile("cad.png")}
              style={{ ...box(-351, -251, 1560) }}
            />
            <div
              style={{
                ...box(0, 0, 860, 620),
                background:
                  "linear-gradient(130deg,#b2f6fa44,#fff0 55%,#1fcfdd1c)",
              }}
            />
            {i === 5 && (
              <div
                style={{
                  ...box(0, 620 * lin(f, 21, 45), 860, 4),
                  background: "#02bda4",
                  boxShadow: "0 0 28px 9px #15e6bd99",
                  opacity: 1 - lin(f, 60, 6),
                }}
              />
            )}
          </div>
        );
      })}
      <div style={{ ...box(142, 260), ...enter(f, 0) }}>
        <Label>CAD　/　图纸整理</Label>
        <div
          style={{
            ...text(234),
            fontFamily: "Arial",
            ...gradient,
            letterSpacing: -15,
            marginTop: 18,
          }}
        >
          {Math.round(114 * pop(f, 2, 38))}
          <span style={{ ...text(66, jade), marginLeft: 26 }}>张候选</span>
        </div>
        <div style={{ ...text(76), ...enter(f, 16) }}>三套图纸，</div>
        <div style={{ ...text(76), ...enter(f, 22) }}>逐张归位。</div>
      </div>
    </AbsoluteFill>
  );
}
function Trace() {
  const f = useCurrentFrame(),
    p = pop(f, 0, 24),
    q = smooth(f, 64, 44);
  return (
    <AbsoluteFill>
      <div
        style={{
          ...box(0, 57, 1920),
          textAlign: "center",
          ...text(89),
          ...enter(f, 0, -60),
          opacity: lin(f, 0, 10) * (1 - lin(f, 62, 9)),
        }}
      >
        四条路径，<span style={gradient}>一路市电。</span>
      </div>
      <div
        style={{
          ...box(228, 202, 1464, 1036),
          ...panel,
          transformOrigin: "20% 28%",
          transform:
            "perspective(2600px) translateY(" +
            (320 * (1 - p) - 600 * q) +
            "px) rotateX(" +
            (1 - p) * 32 +
            "deg) scale(" +
            (1 + 0.048 * p + 0.53 * q) +
            ")",
        }}
      >
        <Img src={staticFile("trace.png")} style={{ width: "100%" }} />
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              ...box(59 + i * 225.5, 557, 188, 68),
              border: "4px solid #00b79e",
              borderRadius: 13,
              boxShadow: "0 0 22px #15dbc974",
              opacity: lin(f, 22 + i * 6, 5) * (1 - lin(f, 49 + i * 4, 15)),
              transform:
                "scale(" + (1.32 - 0.32 * pop(f, 22 + i * 6, 12)) + ")",
            }}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
}
function Evidence() {
  const f = useCurrentFrame(),
    v = pop(f, 0, 25);
  return (
    <AbsoluteFill>
      <div
        style={{
          ...box(785, 155, 1190, 760),
          ...panel,
          opacity: v,
          transform:
            "perspective(1800px) rotateY(" +
            (-14 + 6 * v) +
            "deg) translateX(" +
            ((1 - v) * 800 - (45 * f) / 120) +
            "px)",
        }}
      >
        <Img
          src={staticFile("source.png")}
          style={{ ...box(-414, -315, 2070) }}
        />
      </div>
      <div style={{ ...box(123, 268), ...enter(f) }}>
        <Label>TRACE　/　原图证据</Label>
        <div
          style={{
            ...text(194),
            fontFamily: "Arial",
            ...gradient,
            letterSpacing: -14,
            marginTop: 40,
          }}
        >
          {Math.floor(100 * pop(f, 0, 36))}
          <span style={{ fontSize: 110 }}>%</span>
        </div>
        <div style={{ ...text(77), ...enter(f, 14) }}>原图可追溯</div>
        <div style={{ ...text(38, "#516477"), ...enter(f, 24), marginTop: 44 }}>
          85 个节点　·　88 条候选连接
        </div>
      </div>
    </AbsoluteFill>
  );
}
function Flow() {
  const f = useCurrentFrame(),
    cut = f >= 60;
  const xs = [420, 780, 1140, 1500],
    cabs = ["01", "02", "03", "05", "06", "07"];
  return (
    <AbsoluteFill>
      <div
        style={{
          ...box(0, 75, 1920),
          textAlign: "center",
          ...text(82),
          ...enter(f),
          opacity: lin(f, 0, 9) * (1 - lin(f, 54, 8)),
        }}
      >
        模拟停运 <span style={gradient}>UPS 01</span>
      </div>
      <div
        style={{
          ...box(0, 64, 1920),
          ...center,
          gap: 46,
          ...text(78),
          ...enter(f, 63),
        }}
      >
        <span style={{ color: jade }}>
          <b style={{ fontSize: 128 }}>0</b> 柜停电
        </span>
        <div style={{ width: 3, height: 85, background: "#c2d6db" }} />
        <span style={{ color: amber, ...enter(f, 73) }}>
          <b style={{ fontSize: 128 }}>6</b> 柜失去冗余
        </span>
      </div>
      <div style={{ ...box(0, 300, 1920, 700), ...enter(f, 3, 130) }}>
        <svg width="1920" height="700" style={box(0, 0)}>
          <defs>
            <linearGradient id="rail">
              <stop stopColor={cut ? "#fda23a" : "#39d6bf"} />
              <stop offset="1" stopColor={cut ? "#ef7724" : "#007b89"} />
            </linearGradient>
          </defs>
          {xs.map((x, i) => (
            <g key={x}>
              <path
                d={"M" + x + " 163V310"}
                stroke={i === 0 && cut ? "#b6c1cb" : jade}
                strokeWidth="6"
                strokeDasharray={i === 0 && cut ? "10 10" : "none"}
              />
              {(i > 0 || !cut) && (
                <circle
                  cx={x}
                  cy={162 + ((f * 5 + i * 21) % 148)}
                  r="9"
                  fill="#00cba4"
                  stroke="white"
                  strokeWidth="3"
                />
              )}
            </g>
          ))}
          <rect
            x="230"
            y="300"
            rx="11"
            height="22"
            width={1460 * pop(f, 14, 31)}
            fill="url(#rail)"
          />
          {cabs.map((v, i) => (
            <g key={v} opacity={lin(f, 14 + 3 * i, 8)}>
              <path
                d={"M" + (260 + 280 * i) + " 322V465"}
                stroke={cut ? amber : jade}
                strokeWidth="5"
              />
              <circle
                cx={260 + 280 * i}
                cy={319 + ((f * 5 + i * 32) % 145)}
                r="9"
                stroke="white"
                strokeWidth="3"
                fill={cut ? "#ffa233" : "#00cba4"}
              />
            </g>
          ))}
        </svg>
        {xs.map((x, i) => {
          const off = cut && i === 0,
            color = off ? "#e64a46" : jade;
          return (
            <div
              key={i}
              style={{
                ...box(x - 129, 14, 258, 164),
                ...panel,
                ...center,
                flexDirection: "column",
                ...text(41, color),
                ...enter(f, i * 4),
                border: "3px solid " + color,
                background: off ? "#fff2f3" : "white",
                transform:
                  "scale(" +
                  (pop(f, i * 4, 19) -
                    (i === 0 ? 0.1 * Math.sin(Math.PI * lin(f, 54, 11)) : 0)) +
                  ")",
              }}
            >
              <svg width="67" height="44" viewBox="0 0 67 44">
                <rect
                  x="2"
                  y="4"
                  width="57"
                  height="35"
                  rx="7"
                  stroke={color}
                  fill="none"
                  strokeWidth="4"
                />
                <path d="M64 15V28" stroke={color} strokeWidth="5" />
                <path
                  d="M12 22 Q20 4 30 22 T50 22"
                  stroke={color}
                  strokeWidth="4"
                  fill="none"
                />
              </svg>
              <div style={{ marginTop: 12 }}>
                {off ? "01 · 停运" : "UPS 0" + (i + 1)}
              </div>
            </div>
          );
        })}
        {cabs.map((v, i) => (
          <div
            key={v}
            style={{
              ...box(140 + i * 280, 451, 240, 126),
              ...panel,
              ...center,
              flexDirection: "column",
              ...enter(f, 19 + 3 * i),
              background: cut ? "#fff8ec" : "#fff",
              border: "2px solid " + (cut ? "#ffc37e" : "#b6ede2"),
            }}
          >
            <div style={text(33)}>RPPA-{v}A</div>
            <div style={{ ...text(25, cut ? amber : jade), marginTop: 10 }}>
              {cut ? "冗余下降" : "供电正常"}
            </div>
          </div>
        ))}
        <div
          style={{
            ...box(0, 636, 1920),
            ...text(27, "#536879"),
            textAlign: "center",
            ...enter(f, 35),
          }}
        >
          项目 C　/　1A 支路　·　6 个基准可达列头柜
        </div>
      </div>
      <div
        style={{
          ...box(422, 415),
          opacity: lin(f, 35, 8) * (1 - lin(f, 68, 8)),
          transform:
            "translate(" +
            (1 - pop(f, 35, 22)) * 410 +
            "px," +
            (1 - pop(f, 35, 22)) * 218 +
            "px) scale(" +
            (1 - 0.22 * Math.sin(Math.PI * lin(f, 55, 9))) +
            ")",
        }}
      >
        <svg
          width="74"
          height="84"
          style={{ filter: "drop-shadow(0 5px 5px #20334144)" }}
        >
          <path
            d="M5 4L61 48L35 51L22 75Z"
            fill={ink}
            stroke="white"
            strokeWidth="5"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </AbsoluteFill>
  );
}
function Radius() {
  const f = useCurrentFrame(),
    v = pop(f, 3, 55);
  return (
    <AbsoluteFill>
      <div style={{ ...box(103, 130, 820, 820), ...center, ...enter(f) }}>
        <svg width="820" height="820" style={box(0, 0)}>
          <defs>
            <linearGradient id="ring" x2="0.7" y2="1">
              <stop stopColor="#2263ea" />
              <stop offset=".58" stopColor="#00a1b4" />
              <stop offset="1" stopColor="#23d4a6" />
            </linearGradient>
          </defs>
          {[...Array(120)].map((_, i) => (
            <path
              key={i}
              d={"M410 10V" + (i % 5 ? 23 : 36)}
              strokeWidth={i % 5 ? 2 : 4}
              stroke={i <= 90 * v ? jade : "#cad9e0"}
              transform={"rotate(" + i * 3 + " 410 410)"}
            />
          ))}
          <circle
            cx="410"
            cy="410"
            r="307"
            stroke="#dce9ef"
            strokeWidth="66"
            fill="#ffffff99"
          />
          <circle
            cx="410"
            cy="410"
            r="307"
            stroke="url(#ring)"
            strokeWidth="66"
            strokeLinecap="round"
            fill="none"
            transform="rotate(-90 410 410)"
            pathLength="100"
            strokeDasharray={75 * v + " 101"}
          />
        </svg>
        <div style={{ position: "relative", textAlign: "center" }}>
          <div
            style={{
              ...text(178),
              fontFamily: "Arial",
              letterSpacing: -10,
              ...gradient,
            }}
          >
            {Math.round(75 * v)}
            <span style={{ fontSize: 87 }}>%</span>
          </div>
          <div style={text(39, "#405871")}>末端覆盖率</div>
        </div>
      </div>
      <div style={{ ...box(1035, 296), ...enter(f) }}>
        <Label>BLAST RADIUS　/　优先审阅</Label>
        <div style={{ ...text(100), marginTop: 52 }}>46 项待核，</div>
        <div style={{ ...text(100), ...gradient, ...enter(f, 15) }}>
          先看这 3 项。
        </div>
        <div style={{ ...text(39, "#465e75"), marginTop: 50, ...enter(f, 32) }}>
          涉及 28 台设备，覆盖 6 / 8 个末端
        </div>
      </div>
    </AbsoluteFill>
  );
}
function Rules() {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <div
        style={{
          ...box(0, 92, 1920),
          ...text(92),
          textAlign: "center",
          ...enter(f),
        }}
      >
        一次修正，<span style={gradient}>三处复用。</span>
      </div>
      <div
        style={{
          ...box(0, 253, 1920),
          ...text(36, "#516477"),
          textAlign: "center",
          ...enter(f, 7),
        }}
      >
        项目规则　·　先预览供电影响，再确认应用
      </div>
      <svg width="1920" height="1080">
        {[461, 652, 843].map((y, i) => (
          <path
            key={y}
            d={
              "M704 652H846 Q900 652 900 " +
              (652 + (i - 1) * 54) +
              "V" +
              (y - (i - 1) * 54) +
              " Q900 " +
              y +
              " 954 " +
              y +
              "H1110"
            }
            fill="none"
            stroke={jade}
            strokeWidth="6"
            pathLength="1"
            strokeDasharray={pop(f, 12 + i * 4, 23) + " 2"}
          />
        ))}
      </svg>
      <div
        style={{
          ...box(208, 511, 530, 282),
          ...panel,
          ...center,
          flexDirection: "column",
          background: "linear-gradient(135deg,#006e81,#00ac91)",
          ...enter(f, 2),
        }}
      >
        <div style={text(40, "#e2fffb")}>UPS 输入开关</div>
        <div style={{ ...text(64, "white"), marginTop: 20 }}>01AN-04A-1</div>
      </div>
      {[6, 8, 10].map((n, i) => (
        <div
          key={n}
          style={{
            ...box(1070, 389 + 191 * i, 617, 144),
            ...center,
            ...panel,
            ...text(49),
            gap: 72,
            ...enter(f, 22 + i * 6),
          }}
        >
          01AN-{String(n).padStart(2, "0")}A-1
          <div
            style={{
              ...center,
              borderRadius: 50,
              width: 64,
              height: 64,
              background: "#daf8ef",
              transform: "scale(" + pop(f, 24 + i * 6, 12) + ")",
            }}
          >
            <svg width="38" height="38">
              <path
                d="M4 19L14 29L34 8"
                stroke={jade}
                fill="none"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      ))}
    </AbsoluteFill>
  );
}
const scenes = [
  [0, Brand],
  [90, Sheets],
  [180, Trace],
  [300, Evidence],
  [420, Flow],
  [600, Radius],
  [720, Rules],
  [810, () => <Brand end />],
] as const;
function Scene({
  duration,
  children,
}: {
  duration: number;
  children: React.ReactNode;
}) {
  const f = useCurrentFrame(),
    v = smooth(f, duration - 11, 11);
  return (
    <AbsoluteFill
      style={{
        transform: "scale(" + (1 + (0.022 * f) / duration + v * 0.16) + ")",
        opacity: 1 - v,
      }}
    >
      {children}
    </AbsoluteFill>
  );
}
function Launch() {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        fontFamily:
          'Arial,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif',
        background: "radial-gradient(ellipse at 50% 25%,white 35%,#eef5fb)",
        color: ink,
        overflow: "hidden",
      }}
    >
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse 60% 60% at " +
            (20 + 16 * Math.sin(f / 90)) +
            "% 96%,#abf4e955,transparent),radial-gradient(ellipse 45% 65% at 92% 10%,#c1dbff55,transparent)",
        }}
      />
      {scenes.map(([start, Component], i) => {
        const len = (scenes[i + 1]?.[0] ?? 912) - start;
        return (
          <Sequence key={start} from={start} durationInFrames={len}>
            <Scene duration={len}>
              <Component />
            </Scene>
          </Sequence>
        );
      })}
      <Audio src={staticFile("pulse.wav")} />
    </AbsoluteFill>
  );
}
registerRoot(() => (
  <Composition
    id="Launch"
    component={Launch}
    durationInFrames={900}
    fps={30}
    width={1920}
    height={1080}
  />
));
