import { ListPage } from "@/features/dashboard/screens/ListPage";
import { requireRecordAccess } from "@/features/platform/lib/requireAccess";

type Props = Parameters<typeof ListPage>[0];

export default async function Page(props: Props) {
  await requireRecordAccess();
  return <ListPage {...props} />;
}
