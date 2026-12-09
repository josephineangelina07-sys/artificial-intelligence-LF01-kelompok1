import { useLocation, useNavigate } from 'react-router-dom';
import RubberSegment from './effects/RubberSegment';
import { BookmarkIcon, HashIcon, HomeIcon, UserIcon } from './Icons';

const NAV_ITEMS = [
  { to: '/', label: 'Beranda', Icon: HomeIcon },
  { to: '/topik', label: 'Topik', Icon: HashIcon },
  { to: '/tersimpan', label: 'Tersimpan', Icon: BookmarkIcon },
  { to: '/akun', label: 'Akun', Icon: UserIcon },
];

export default function BottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const activeRoute =
    NAV_ITEMS.find((item) =>
      item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
    )?.to || '/';

  const options = NAV_ITEMS.map(({ to, label, Icon }) => ({
    value: to,
    label,
    ariaLabel: label,
    render: (isActive) => (
      <>
        <Icon size={20} />
        <span className="text-[11px] leading-[14px]">{label}</span>
        {isActive && <span className="sr-only">(halaman aktif)</span>}
      </>
    ),
  }));

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[390px] bg-card border-t border-line min-[391px]:border-x min-[391px]:border-line px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))]"
    >
      <RubberSegment
        options={options}
        value={activeRoute}
        onChange={(nextRoute) => {
          if (nextRoute !== activeRoute) {
            navigate(nextRoute);
          }
        }}
        equalWidth
        squash={4}
        glide={65}
        draggable
        role="navigation"
        ariaLabel="Menu utama NewsBit"
        className="w-full"
        thumbInsetClassName="top-0 bottom-0"
        thumbClassName="rounded-[10px] bg-ink shadow-card"
        itemClassName="min-h-11 py-1 rounded-[10px] flex flex-col items-center justify-center gap-0.5"
        activeItemClassName="text-card font-semibold"
        inactiveItemClassName="text-ink-soft hover:text-ink"
      />
    </nav>
  );
}
