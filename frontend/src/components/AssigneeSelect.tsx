import type { ComponentProps } from 'react';
import { useUser } from '../app/session';
import { useMembers } from '../lib/queries';
import { Select } from './ui';

/** Admins and Agents of the organization; the API accepts nobody else. */
export function AssigneeSelect(props: ComponentProps<'select'>) {
  const user = useUser();
  const { data: members = [] } = useMembers();
  return (
    <Select {...props}>
      <option value="">Unassigned</option>
      {members
        .filter((member) => member.role !== 'VIEWER')
        .map((member) => (
          <option key={member.id} value={member.id}>
            {member.id === user.id ? `${member.name} (you)` : member.name}
          </option>
        ))}
    </Select>
  );
}
