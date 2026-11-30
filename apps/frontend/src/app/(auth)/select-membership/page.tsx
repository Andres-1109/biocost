import { Suspense } from "react";
import { SelectMembership } from "./select-membership";

export default function SelectMembershipPage() {
  return (
    <Suspense>
      <SelectMembership />
    </Suspense>
  );
}
