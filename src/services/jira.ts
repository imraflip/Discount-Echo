import api, { route, type Route } from '@forge/api';

export interface JiraPermissions {
  browse: boolean;
  edit: boolean;
  administer: boolean;
  createIssues: boolean;
}

export interface JiraIssue {
  id: string;
  key: string;
  summary: string;
  isDone: boolean;
  /** The status name, for example "Approved". */
  status: string;
}

/** Everything we ask of Jira. Every call but getTicket runs as the user, so Jira's own permissions apply. */
export interface Jira {
  getPermissions(target: { projectId: string; issueId?: string | null }): Promise<JiraPermissions>;
  createIssue(projectId: string, summary: string): Promise<{ id: string; key: string }>;
  addComment(issueId: string, body: unknown): Promise<string>;
  /** The key and the name of the status right now, read as the app. Check browse first. */
  getTicket(issueId: string): Promise<{ key: string; status: string }>;
  findIssues(projectId: string, issueIds: string[]): Promise<JiraIssue[]>;
  getNames(accountIds: string[]): Promise<Map<string, string>>;
  searchPeople(query: string): Promise<{ accountId: string; name: string }[]>;
}

export class JiraError extends Error {
  constructor(
    readonly status: number,
    readonly operation: string,
  ) {
    super(`Jira answered ${status} to ${operation}`);
    this.name = 'JiraError';
  }
}

async function request<T>(operation: string, path: Route, body?: unknown, as: 'user' | 'app' = 'user'): Promise<T> {
  const response = await (as === 'app' ? api.asApp() : api.asUser()).requestJira(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new JiraError(response.status, operation);
  return (await response.json()) as T;
}

const PERMISSIONS = 'BROWSE_PROJECTS,EDIT_ISSUES,ADMINISTER_PROJECTS,CREATE_ISSUES';

export const jira: Jira = {
  async getPermissions({ projectId, issueId }) {
    const path = issueId
      ? route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=${PERMISSIONS}`
      : route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=${PERMISSIONS}`;
    try {
      const { permissions } = await request<{ permissions: Record<string, { havePermission: boolean }> }>('permissions', path);
      const has = (key: string): boolean => permissions[key]?.havePermission === true;
      return { browse: has('BROWSE_PROJECTS'), edit: has('EDIT_ISSUES'), administer: has('ADMINISTER_PROJECTS'), createIssues: has('CREATE_ISSUES') };
    } catch (error) {
      // Jira says 404 for something this person may not see.
      if (error instanceof JiraError && [401, 403, 404].includes(error.status)) {
        return { browse: false, edit: false, administer: false, createIssues: false };
      }
      throw error;
    }
  },

  async createIssue(projectId, summary) {
    const meta = await request<{ issueTypes?: { id: string; subtask: boolean }[] }>(
      'issue types',
      route`/rest/api/3/issue/createmeta/${projectId}/issuetypes`,
    );
    const type = meta.issueTypes?.find((t) => !t.subtask);
    if (!type) throw new JiraError(404, 'issue types');
    return request('create issue', route`/rest/api/3/issue`, {
      fields: { project: { id: projectId }, issuetype: { id: type.id }, summary },
    });
  },

  async addComment(issueId, body) {
    return (await request<{ id: string }>('add comment', route`/rest/api/3/issue/${issueId}/comment`, { body })).id;
  },

  async getTicket(issueId) {
    const issue = await request<{ key: string; fields: { status: { name: string } } }>('get ticket', route`/rest/api/3/issue/${issueId}?fields=status`, undefined, 'app');
    return { key: issue.key, status: issue.fields.status.name };
  },

  async findIssues(projectId, issueIds) {
    // Ids come from our own table, and only digits may reach the query.
    const ids = issueIds.filter((id) => /^\d+$/.test(id));
    if (ids.length === 0 || !/^\d+$/.test(projectId)) return [];
    const found: JiraIssue[] = [];
    // One search answers for 100 tickets at most.
    for (let start = 0; start < ids.length; start += 100) {
      const { issues } = await request<{ issues: { id: string; key: string; fields: { summary: string; status: { name: string; statusCategory: { key: string } } } }[] }>(
        'find issues',
        route`/rest/api/3/search/jql`,
        { jql: `project = ${projectId} AND id in (${ids.slice(start, start + 100).join(', ')})`, fields: ['summary', 'status'], maxResults: 100 },
      );
      found.push(...issues.map((i) => ({ id: i.id, key: i.key, summary: i.fields.summary, status: i.fields.status.name, isDone: i.fields.status.statusCategory.key === 'done' })));
    }
    return found;
  },

  async getNames(accountIds) {
    const names = new Map<string, string>();
    if (accountIds.length === 0) return names;
    const query = new URLSearchParams([['maxResults', '100'], ...accountIds.map((id): [string, string] => ['accountId', id])]);
    try {
      const { values } = await request<{ values: { accountId: string; displayName: string }[] }>('user names', route`/rest/api/3/user/bulk?${query}`);
      for (const user of values) names.set(user.accountId, user.displayName);
    } catch (error) {
      // Some people may not look others up. The app still works without the names.
      if (!(error instanceof JiraError)) throw error;
    }
    return names;
  },

  async searchPeople(query) {
    const users = await request<{ accountId: string; displayName: string; accountType: string; active: boolean }[]>(
      'user search',
      route`/rest/api/3/user/search?query=${query}&maxResults=20`,
    );
    return users.filter((u) => u.accountType === 'atlassian' && u.active).map((u) => ({ accountId: u.accountId, name: u.displayName }));
  },
};
