import Mangi from './Mangi.jsx';

export default function DeliveryArt() {
  return (
    <svg className="delivery-art" viewBox="0 0 440 320" aria-hidden="true">
      <circle cx="225" cy="170" r="147" fill="#fff2c3" />
      <path d="M31 109h65a16 16 0 0 0-17-13 21 21 0 0 0-39 4q-9 0-9 9m290-43h81q-3-14-20-14a23 23 0 0 0-42 2q-15-2-19 12" fill="#fff" />
      <g fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round">
        <path d="M23 174h41m-19 16h22m-53 17h45M366 136h49m-25 16h38" />
      </g>
      <ellipse cx="223" cy="284" rx="179" ry="10" fill="#ba6413" opacity=".24" />
      {[133, 311].map(x => (
        <g key={x}>
          <circle cx={x} cy="248" r="36" fill="#222529" />
          <circle cx={x} cy="248" r="19" fill="#fff" />
          <circle cx={x} cy="248" r="10" fill="#a0a5a8" />
        </g>
      ))}
      <g strokeLinecap="round" strokeLinejoin="round">
        <rect x="72" y="128" width="83" height="75" rx="12" fill="#245742" />
        <rect x="68" y="122" width="90" height="21" rx="7" fill="#398660" />
        <path d="M103 122h20v40l-10-6-10 6z" fill="#ffce50" />
        <path d="M310 248l-32-86-26-3" stroke="#303338" strokeWidth="12" fill="none" />
        <path d="M76 239q1-52 56-52h52q26 0 35 40h36q33-25 13-72h29q24 56-27 96h-76q-12-44-58-44-33 0-46 32z" fill="#e9532d" />
        <path d="M83 226q14-35 64-30h34q26 0 30 37h-27q-29-44-101-7M265 233q10-37 55-29 29 4 37 36-43-30-92-7" fill="#ff7842" />
        <rect x="125" y="179" width="89" height="17" rx="8" fill="#242629" />
        <path d="M271 158q5-16 34-16v35q-30 0-34-19" fill="#e9532d" />
        <ellipse cx="305" cy="159" rx="8" ry="17" fill="#fff" />
        <path d="M276 136l-5-15" stroke="#242629" strokeWidth="5" />
        <circle cx="269" cy="116" r="10" fill="#242629" />
        <path d="M194 161q45-6 39 51h13" stroke="#242629" strokeWidth="15" fill="none" />
        <svg x="122" y="20" width="174" height="171"><Mangi mood="wave" /></svg>
        <path d="M171 147q27 27 78 12" fill="none" stroke="#f19112" strokeWidth="12" />
        <circle cx="250" cy="159" r="10" fill="#ffb419" />
        <path d="M105 72v24m-12-12h24m230 8v20m-10-10h20" stroke="#295a42" strokeWidth="5" />
      </g>
    </svg>
  );
}
