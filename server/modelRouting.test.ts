import { afterAll, describe, expect, test } from 'bun:test';
import { AGENTS } from '../shared/agents';
import type { AgentId, ProviderId } from '../shared/types';

// DB di memori: test tidak menyentuh data/pangid-office.db milik pengguna dan tidak
// meninggalkan file apa pun. Env harus disetel sebelum modul server dimuat, jadi impornya
// dinamis — bukan `beforeAll`, supaya urutannya tidak bergantung pada runner.
process.env.PANGID_DB = ':memory:';

const { checkStaleRouting, rankModels, repairStaleRouting, suggestAgentModel, tierOf } = await import('./modelMatch');
const {
  db,
  getAgentConfigs,
  getLatestRoutingRun,
  listAgentRoutingVersions,
  newRoutingRunId,
  saveAgentConfig,
  undoModelMatchRun,
} = await import('./db');

afterAll(() => {
  try {
    db.close();
  } catch {
    // Koneksi mungkin sudah ditutup; tidak memengaruhi hasil test.
  }
});

describe('heuristik pencocokan model', () => {
  test('versi bercabang lebih baru diurutkan lebih dulu', () => {
    expect(rankModels(['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.7-flash'])).toEqual([
      'gemini-3.8-flash',
      'gemini-3.7-flash',
      'gemini-3.6-flash',
    ]);
  });

  test('ukuran parameter (27b/14b) tidak dianggap versi', () => {
    // Kalau "27b" dibaca sebagai versi 27, model itu akan melompati gemini-3.5-flash.
    // Dengan perilaku yang benar, keduanya ber-versi 0 dan diurutkan menurut nama.
    expect(rankModels(['qwen-14b', 'gemini-3.5-flash', 'qwen-27b'])).toEqual([
      'gemini-3.5-flash',
      'qwen-14b',
      'qwen-27b',
    ]);
  });

  test('model uji coba (preview/exp/beta) berada setelah model stabil', () => {
    expect(rankModels(['gemini-3.8-flash-preview', 'gemini-3.5-flash'])).toEqual([
      'gemini-3.5-flash',
      'gemini-3.8-flash-preview',
    ]);
  });

  test('vendor umum didahulukan di atas model komunitas pada id ber-slash', () => {
    expect(rankModels(['community/roleplay-70b', 'openai/gpt-6.2-astra'])).toEqual([
      'openai/gpt-6.2-astra',
      'community/roleplay-70b',
    ]);
    // Prioritas vendor berlaku sebelum urutan versi.
    expect(rankModels(['community/llama-9.9', 'openai/gpt-4'])).toEqual([
      'openai/gpt-4',
      'community/llama-9.9',
    ]);
  });

  test('model non-chat dibuang, bukan dipilih', () => {
    expect(tierOf('gemini-embedding-001')).toBeNull();
    expect(tierOf('lyria-3-pro-preview')).toBeNull();
    expect(tierOf('nano-banana-pro-preview')).toBeNull();
    expect(tierOf('gemini-2.5-flash')).toBe('fast');

    expect(suggestAgentModel('nova', ['gemini-embedding-001', 'lyria-3-pro-preview', 'gemini-2.5-flash'])).toBe(
      'gemini-2.5-flash',
    );
  });

  test('balanced dan creative memilih model cepat sebelum model reasoning', () => {
    // Katalog lengkap punya model "pro" yang jauh lebih mahal; tugas harian tidak perlu itu.
    const models = ['gemini-2.5-pro', 'gemini-3.5-flash'];
    expect(suggestAgentModel('eira', models)).toBe('gemini-3.5-flash'); // balanced
    expect(suggestAgentModel('lexi', models)).toBe('gemini-3.5-flash'); // creative
    expect(suggestAgentModel('nova', models)).toBe('gemini-2.5-pro'); // reasoning
  });

  test('balanced memakai tier menengah lebih dulu bila tersedia', () => {
    expect(suggestAgentModel('eira', ['gemini-3.5-flash', 'qwen-14b'])).toBe('qwen-14b');
  });

  test('tanpa model chat yang layak, tidak ada saran (bukan katalog acak)', () => {
    expect(suggestAgentModel('nova', ['gemini-embedding-001'])).toBeNull();
    expect(suggestAgentModel('nova', [])).toBeNull();
  });
});

describe('riwayat routing', () => {
  test('snapshot identik tidak menambah versi', () => {
    saveAgentConfig('nova', { provider: 'gemini', model: 'gemini-3.8-flash' }, 'edit');
    const count = listAgentRoutingVersions('nova').length;

    saveAgentConfig('nova', { provider: 'gemini', model: 'gemini-3.8-flash' }, 'edit');
    saveAgentConfig('nova', { provider: 'gemini', model: 'gemini-3.8-flash' }, 'match');

    expect(listAgentRoutingVersions('nova').length).toBe(count);
  });

  test('menyimpan 50 versi terbaru per agent', () => {
    for (let i = 0; i < 60; i += 1) {
      saveAgentConfig('kai', { model: `test-model-${i}` }, 'edit');
    }
    const versions = listAgentRoutingVersions('kai');
    expect(versions.length).toBe(50);
    expect(versions[0].model).toBe('test-model-59');
    // Versi paling lama yang dipertahankan: perubahan ke-11, bukan yang pertama.
    expect(versions[49].model).toBe('test-model-10');
  });
});

describe('pembatalan pencocokan model', () => {
  // Pembanding routing penuh (bukan hanya model) supaya provider/temperature yang ikut berubah
  // juga ketahuan.
  const routing = (agentId: AgentId) => {
    const config = getAgentConfigs().find((c) => c.agentId === agentId);
    if (!config) throw new Error(`agent ${agentId} tidak punya config`);
    return { provider: config.provider, model: config.model, temperature: config.temperature };
  };

  // Describe "riwayat routing" di atas memakai nova/kai. Setiap test di sini menghapus riwayat
  // agent yang dipakainya lebih dulu, supaya hasilnya tidak bergantung pada urutan test.
  const clearHistory = (...agentIds: AgentId[]) => {
    for (const agentId of agentIds) {
      db.prepare('DELETE FROM agent_routing_history WHERE agent_id = ?').run(agentId);
    }
  };

  test('agent yang diubah manual setelah pencocokan dilewati', () => {
    const ids = ['nova', 'kai', 'sentinel'] as const;
    clearHistory(...ids);
    // Routing awal: menjadi acuan pemulihan dan mencerminkan agent yang sudah punya model.
    for (const id of ids) saveAgentConfig(id, { provider: 'gemini', model: `before-${id}` }, 'edit');
    // Pencocokan tidak menyentuh temperature, jadi acuannya keadaan sebelum pencocokan,
    // bukan angka tetap.
    const before = { nova: routing('nova'), kai: routing('kai'), sentinel: routing('sentinel') };

    const runId = newRoutingRunId();
    for (const id of ids) saveAgentConfig(id, { provider: 'gemini', model: `match-${id}` }, 'match', runId);
    // Perubahan tangan pengguna sesudah pencocokan: harus bertahan saat paket dibatalkan.
    saveAgentConfig('nova', { model: 'manual-after-match' }, 'edit');

    const status = getLatestRoutingRun()!;
    expect(status.runId).toBe(runId);
    expect(status.total).toBe(3);
    expect(status.applicable).toBe(2);

    const undo = undoModelMatchRun(runId);
    expect([...undo.restored].sort()).toEqual(['kai', 'sentinel']);
    expect(undo.skipped).toEqual([{ agentId: 'nova', reason: 'changed' }]);

    expect(routing('nova')).toEqual({ ...before.nova, model: 'manual-after-match' });
    expect(routing('kai')).toEqual(before.kai);
    expect(routing('sentinel')).toEqual(before.sentinel);
  });

  test('pembatalan kedua tidak mengubah apa pun', () => {
    const ids = ['eira', 'lexi'] as const;
    clearHistory(...ids);
    for (const id of ids) saveAgentConfig(id, { provider: 'gemini', model: `before-${id}` }, 'edit');

    const runId = newRoutingRunId();
    for (const id of ids) saveAgentConfig(id, { provider: 'gemini', model: `match-${id}` }, 'match', runId);

    const first = undoModelMatchRun(runId);
    expect([...first.restored].sort()).toEqual(['eira', 'lexi']);
    const afterFirst = { eira: routing('eira'), lexi: routing('lexi') };
    const status = getLatestRoutingRun()!;
    expect(status.runId).toBe(runId);
    expect(status.applicable).toBe(0);

    const second = undoModelMatchRun(runId);
    expect(second.restored).toEqual([]);
    expect(second.skipped.map((s) => s.reason)).toEqual(['changed', 'changed']);
    expect(second.skipped.map((s) => s.agentId).sort()).toEqual(['eira', 'lexi']);
    expect({ eira: routing('eira'), lexi: routing('lexi') }).toEqual(afterFirst);
  });

  test('agent tanpa riwayat sebelumnya dikosongkan, bukan dilewati', () => {
    clearHistory('sentinel', 'kai');
    const runId = newRoutingRunId();
    saveAgentConfig('sentinel', { provider: 'gemini', model: 'match-sentinel' }, 'match', runId);
    saveAgentConfig('kai', { provider: 'gemini', model: 'match-kai' }, 'match', runId);
    // Bentuk data instalasi lama: buang snapshot "sebelum" milik sentinel, sehingga baris
    // pencocokan itu satu-satunya riwayatnya dan tidak ada yang bisa dipulihkan persis.
    db.prepare('DELETE FROM agent_routing_history WHERE agent_id = ? AND run_id IS NULL').run('sentinel');
    expect(listAgentRoutingVersions('sentinel').map((v) => v.source)).toEqual(['match']);
    // Agent lain diubah manual sesudah pencocokan: harus dilewati, bukan direset.
    saveAgentConfig('kai', { model: 'manual-kai' }, 'edit');

    const temperature = routing('sentinel').temperature;
    const undo = undoModelMatchRun(runId);

    // Dua alasan berbeda: "direset" untuk yang belum punya routing, "changed" untuk yang manual.
    expect(undo.reset).toEqual(['sentinel']);
    expect(undo.restored).toEqual([]);
    expect(undo.skipped).toEqual([{ agentId: 'kai', reason: 'changed' }]);

    // Routing kosong = mewarisi provider default, temperature tetap seperti semula.
    expect(routing('sentinel')).toEqual({ provider: null, model: '', temperature });
    const latest = listAgentRoutingVersions('sentinel')[0];
    expect({ source: latest.source, provider: latest.provider, model: latest.model }).toEqual({
      source: 'revert',
      provider: null,
      model: '',
    });
    // Tidak ada lagi yang masih berada di snapshot pencocokan, jadi tidak bisa dibatalkan lagi.
    expect(getLatestRoutingRun()!.applicable).toBe(0);
  });
});

describe('pemeriksaan routing usang', () => {
  // Daftar agent nyata, bukan salinan manual: agent baru otomatis ikut dibersihkan dan dihitung.
  const ALL_AGENTS: AgentId[] = AGENTS.map((agent) => agent.id);

  // Mulai dari routing kosong supaya hasil tidak bergantung pada test sebelumnya.
  const resetRouting = () => {
    for (const agentId of ALL_AGENTS) saveAgentConfig(agentId, { provider: null, model: '' });
  };

  const live = (byProvider: Record<string, string[] | Error>) => async (provider: ProviderId) => {
    const value = byProvider[provider];
    if (value instanceof Error) throw value;
    return value ?? [];
  };

  test('menandai model yang tidak ada di daftar live provider yang dipakainya', async () => {
    resetRouting();
    saveAgentConfig('nova', { provider: 'gemini', model: 'gemini-3.8-flash' });
    saveAgentConfig('kai', { provider: 'gemini', model: 'gemini-2.5-flash' });
    saveAgentConfig('eira', { provider: 'openai', model: 'gpt-4o' });

    const report = await checkStaleRouting(
      live({
        gemini: ['gemini-3.8-flash', 'gemini-3.7-flash'],
        openai: new Error('API key OpenAI belum diisi.'),
      }),
    );

    expect(report.stale.map((s) => s.agentId)).toEqual(['kai']);
    expect(report.stale[0]).toMatchObject({
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      model: 'gemini-2.5-flash',
    });
    // 2 model gemini eksplisit + 7 agent yang memakai model default Gemini yang tersedia;
    // model eira tidak terhitung karena providernya gagal dihubungi.
    expect(report.checked).toBe(ALL_AGENTS.length - 1);
    expect(report.skipped).toBe(0);
    expect(report.staleDefaults).toEqual([]);
    // Provider yang gagal dihubungi tidak boleh membuat modelnya dituduh usang.
    expect(report.unknown).toEqual([
      {
        provider: 'openai',
        providerLabel: 'OpenAI',
        agents: ['eira'],
        reason: 'API key OpenAI belum diisi.',
      },
    ]);
  });

  test('alias bawaan aplikasi tidak dianggap usang', async () => {
    resetRouting();
    saveAgentConfig('lexi', { provider: 'openrouter', model: 'openrouter/free' });

    // Agent lain tanpa model sendiri memakai default Gemini; sediakan agar tidak ikut usang.
    const report = await checkStaleRouting(
      live({ gemini: ['gemini-3.8-flash'], openrouter: ['openai/gpt-4o-mini'] }),
    );

    expect(report.stale).toEqual([]);
    expect(report.staleDefaults).toEqual([]);
    expect(report.unknown).toEqual([]);
    expect(report.checked).toBe(ALL_AGENTS.length - 1);
    expect(report.skipped).toBe(1);
  });

  test('model default provider yang hilang ikut ditandai beserta penggantinya', async () => {
    resetRouting();
    saveAgentConfig('nova', { provider: 'gemini', model: 'gemini-3.7-flash' });

    // Gemini default di settings masih gemini-3.8-flash, tetapi provider hanya menawarkan versi lama.
    const report = await checkStaleRouting(live({ gemini: ['gemini-3.7-flash', 'gemini-3.5-flash'] }));

    expect(report.stale).toEqual([]);
    expect(report.staleDefaults).toHaveLength(1);
    expect(report.staleDefaults[0]).toMatchObject({
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      model: 'gemini-3.8-flash',
      suggestion: 'gemini-3.7-flash',
    });
    // Agent yang mengikuti default ikut dilaporkan, bukan hanya dihitung sebagai dilewati.
    expect(report.staleDefaults[0].agents).toEqual(
      ALL_AGENTS.filter((agentId) => agentId !== 'nova').sort(),
    );
    expect(report.checked).toBe(ALL_AGENTS.length);
    expect(report.skipped).toBe(0);
  });

  test('perbaiki semua routing usang mencatat satu paket yang bisa dibatalkan', async () => {
    resetRouting();
    saveAgentConfig('nova', { provider: 'gemini', model: 'gemini-9.9-flash' });

    const { runId, repaired } = await repairStaleRouting(
      live({ gemini: ['gemini-3.8-flash', 'gemini-3.7-flash'] }),
    );

    expect(repaired).toBe(1);
    expect(runId).not.toBeNull();
    const novaAfter = getAgentConfigs().find((config) => config.agentId === 'nova')!;
    expect(novaAfter.provider).toBe('gemini');
    expect(novaAfter.model).not.toBe('gemini-9.9-flash');

    const undo = undoModelMatchRun(runId!);
    expect(undo.restored).toEqual(['nova']);
    const novaUndone = getAgentConfigs().find((config) => config.agentId === 'nova')!;
    expect(novaUndone.provider).toBe('gemini');
    expect(novaUndone.model).toBe('gemini-9.9-flash');
  });

  test('perbaiki semua juga menangani model default usang sebagai satu paket', async () => {
    resetRouting();

    const { runId, repaired } = await repairStaleRouting(live({ gemini: ['gemini-3.7-flash'] }));

    expect(repaired).toBe(ALL_AGENTS.length);
    expect(runId).not.toBeNull();
    // Agent yang tadinya mengikuti default kini dipin ke model pengganti.
    const kaiAfter = getAgentConfigs().find((config) => config.agentId === 'kai')!;
    expect(kaiAfter.model).toBe('gemini-3.7-flash');

    const undo = undoModelMatchRun(runId!);
    expect(undo.restored).toHaveLength(ALL_AGENTS.length);
    const kaiUndone = getAgentConfigs().find((config) => config.agentId === 'kai')!;
    expect(kaiUndone.provider).toBeNull();
    expect(kaiUndone.model).toBe('');
  });
});
