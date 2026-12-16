import React from 'react';

export type PaymentMethodId = 'visa' | 'mastercard' | 'promptpay' | 'truemoney' | 'kbank' | 'cash';

export function CePaymentBadge({ method }: { method: PaymentMethodId }) {
  switch (method) {
    case 'visa':
      return <span data-layer="icon/pay-visa" className="px-2 py-0.5 rounded-md bg-[#1a1f71] text-white text-[10px] font-extrabold tracking-wider">VISA</span>;
    case 'mastercard':
      return (
        <span data-layer="icon/pay-mastercard" className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#132540]">
          <span className="w-3 h-3 rounded-full bg-[#eb001b]" />
          <span className="w-3 h-3 -ml-1.5 rounded-full bg-[#f79e1b]/90" />
        </span>
      );
    case 'promptpay':
      return <span data-layer="icon/pay-promptpay" className="px-2 py-0.5 rounded-md bg-[#003d6b] text-[#3fe0ff] text-[10px] font-bold">QR PromptPay</span>;
    case 'truemoney':
      return <span data-layer="icon/pay-truemoney" className="px-2 py-0.5 rounded-md bg-[#ff6a00]/20 border border-[#ff6a00]/50 text-[#ffb074] text-[10px] font-bold">TrueMoney</span>;
    case 'kbank':
      return <span data-layer="icon/pay-kbank" className="px-2 py-0.5 rounded-md bg-[#138f2d]/25 border border-[#44d895]/45 text-[#44d895] text-[10px] font-bold">KBank</span>;
    default:
      return <span data-layer="icon/pay-cash" className="px-2 py-0.5 rounded-md bg-white/10 text-[#f4f7fa] text-[10px] font-bold">Cash</span>;
  }
}
