import { CreatePage } from "@/features/dashboard/screens/CreatePage";
import { requireRecordAccess } from "@/features/platform/lib/requireAccess";

type Props = Parameters<typeof CreatePage>[0];

export default async function Page(props: Props) {
  await requireRecordAccess();
  return <CreatePage {...props} />;
}
