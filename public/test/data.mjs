export const categories = [
  { name: '식비', percent: 31.2, amount: 575000 }, { name: '교통', percent: 12, amount: 221000 },
  { name: '쇼핑', percent: 18.4, amount: 340000 }, { name: '생활', percent: 17.1, amount: 315000 },
  { name: '구독', percent: 8.7, amount: 160000 }, { name: '기타', percent: 12.6, amount: 234000 },
];
export const allocations = [['적금',20,600000],['예금',15,450000],['투자',25,750000],['생활비',25,750000],['비상금',5,150000],['월정액',5,150000],['연간권(월환산)',5,150000]].map(([name, percent, amount]) => ({name,percent,amount}));
export const fixedItems = [['월세/관리비',650000],['통신비',80000],['보험',190000],['구독서비스',70000],['교통 정기권',130000]].map(([name,amount])=>({name,amount}));
export const reserveItems = [['카드 연회비',80000],['멤버십',50000],['클라우드/도메인',40000],['교육/라이선스',40000]].map(([name,amount])=>({name,amount}));
export const formatWon = n => `₩${Number(n).toLocaleString('en-US')}`;
