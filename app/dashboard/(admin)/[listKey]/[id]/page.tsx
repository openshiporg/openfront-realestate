import { ItemPage } from "@/features/dashboard/screens/ItemPage";
import { requireRecordAccess } from "@/features/platform/lib/requireAccess";

type Props = Parameters<typeof ItemPage>[0];

export default async function Page(props: Props) {
  const { listKey, id } = (await props.params) as { listKey: string; id: string };
  await requireRecordAccess(listKey, id);
  return <ItemPage {...props} />;
}
