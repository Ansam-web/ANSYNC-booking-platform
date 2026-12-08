import { mutateService } from "@/lib/service-management";

type Context = { params: Promise<{ serviceId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return mutateService(request, "update", (await params).serviceId);
}

export async function DELETE(request: Request, { params }: Context) {
  return mutateService(request, "delete", (await params).serviceId);
}
