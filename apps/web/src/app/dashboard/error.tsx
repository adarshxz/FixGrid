'use client';
import { Btn, Empty } from '@/features/ui';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Empty title="Unable to open this page">
      <Btn kind="line" onClick={reset}>
        Try again
      </Btn>
    </Empty>
  );
}
