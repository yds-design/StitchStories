import { NextRequest, NextResponse } from "next/server";
import {
  deleteCustomProviderServerOnly,
  deleteCustomVaultKeyServerOnly,
  getMaskedApiKeys,
  getMaskedCustomProviders,
  getMaskedCustomVaultKeys,
  getSecretsEncryptionStatus,
  readAppSettings,
  saveApiKeyServerOnly,
  upsertCustomProviderServerOnly,
  upsertCustomVaultKeyServerOnly,
  writeAppSettings,
  type ApiKeyProvider,
  type AppSettings,
  type CustomProviderConfig,
  type CustomVaultKeyMeta,
} from "@/lib/appSettings";
import { getActiveApiCapabilities } from "@/lib/orchestrator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_PROVIDERS: ApiKeyProvider[] = [
  "gemini",
  "groq",
  "openai",
  "anthropic",
  "elevenlabs",
  "pexels",
];

export async function GET() {
  try {
    const [settings, keys, customProviders, customVaultKeys, capabilities] =
      await Promise.all([
        readAppSettings(),
        getMaskedApiKeys(),
        getMaskedCustomProviders(),
        getMaskedCustomVaultKeys(),
        getActiveApiCapabilities(),
      ]);
    const encryptionStatus = getSecretsEncryptionStatus();
    return NextResponse.json({
      settings,
      keys,
      customProviders,
      customVaultKeys,
      capabilities,
      encryptionStatus,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = (await req.json()) as Partial<AppSettings>;
    // Never overwrite custom provider/vault lists from bulk settings save unless omitted
    const safePatch: Partial<AppSettings> = { ...body };
    delete safePatch.customProviders;
    delete safePatch.customVaultKeys;
    const settings = await writeAppSettings(safePatch);
    const [keys, customProviders, customVaultKeys] = await Promise.all([
      getMaskedApiKeys(),
      getMaskedCustomProviders(),
      getMaskedCustomVaultKeys(),
    ]);
    return NextResponse.json({ settings, keys, customProviders, customVaultKeys });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid settings payload" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "custom_provider" | "custom_vault_key";
      provider?: ApiKeyProvider;
      value?: string;
      customProvider?: CustomProviderConfig;
      apiKey?: string;
      vaultKey?: CustomVaultKeyMeta;
      secretValue?: string;
    };

    if (body.action === "custom_provider" && body.customProvider) {
      await upsertCustomProviderServerOnly(body.customProvider, body.apiKey);
      const customProviders = await getMaskedCustomProviders();
      return NextResponse.json({ customProviders, saved: body.customProvider.id });
    }

    if (body.action === "custom_vault_key" && body.vaultKey) {
      await upsertCustomVaultKeyServerOnly(body.vaultKey, body.secretValue);
      const customVaultKeys = await getMaskedCustomVaultKeys();
      return NextResponse.json({ customVaultKeys, saved: body.vaultKey.slug });
    }

    if (!body.provider || !ALLOWED_PROVIDERS.includes(body.provider)) {
      return NextResponse.json({ error: "Unsupported API provider" }, { status: 400 });
    }
    await saveApiKeyServerOnly(body.provider, body.value ?? "");
    const keys = await getMaskedApiKeys();
    return NextResponse.json({ keys, saved: body.provider });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save key" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const type = sp.get("type") ?? "";
    const id = (sp.get("id") ?? "").trim();

    if (!id) {
      return NextResponse.json({ error: "id is required." }, { status: 400 });
    }

    if (type === "custom_provider") {
      await deleteCustomProviderServerOnly(id);
      const customProviders = await getMaskedCustomProviders();
      return NextResponse.json({ customProviders, deleted: id });
    }

    if (type === "custom_vault_key") {
      await deleteCustomVaultKeyServerOnly(id);
      const customVaultKeys = await getMaskedCustomVaultKeys();
      return NextResponse.json({ customVaultKeys, deleted: id });
    }

    return NextResponse.json({ error: "Unsupported delete type." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete entry" },
      { status: 400 }
    );
  }
}
