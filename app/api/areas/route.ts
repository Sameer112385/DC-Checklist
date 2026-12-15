import {authorize,errorResponse,AccessError} from '../../../lib/supabase-server';
import {readTemplates,areaInput,areaNames} from '../../../lib/company';
export const dynamic='force-dynamic';
export async function POST(req:Request){try{const client=await authorize(req,['admin']);const value=areaInput(await req.json(),await readTemplates(client));const {error}=await client.from('dc_checklist_areas').insert(value);if(error)return Response.json({error:error.code==='23505'?'This area already exists at this location.':'Could not add location.'},{status:error.code==='23505'?409:500});return Response.json(value,{status:201,headers:{'Cache-Control':'no-store'}})}catch(e){return errorResponse(e,'Could not add location.')}}

export async function PATCH(req: Request) {
  try {
    const client = await authorize(req, ['admin']);
    const input = await req.json();
    const templates = await readTemplates(client);
    const area = templates.find(entry => entry.id === input?.id);
    if (!area) throw new AccessError('Checklist area not found.', 404);
    const names = areaNames(input, templates, area.id);
    const table = area.createdDate ? 'dc_checklist_areas' : 'dc_builtin_area_names';
    const update = await client.from(table).update(names).eq('id', area.id).select('id').maybeSingle();
    if (update.error?.code === '23505') throw new AccessError('This area already exists at this location.', 409);
    if (update.error) throw update.error;
    if (!update.data) {
      if (area.createdDate) throw new AccessError('Checklist area not found.', 404);
      const {error} = await client.from(table).insert({id: area.id, ...names});
      if (error?.code === '23505') throw new AccessError('The area was updated elsewhere or the name is in use. Refresh and try again.', 409);
      if (error) throw error;
    }
    return Response.json({id: area.id, ...names}, {headers: {'Cache-Control': 'no-store'}});
  } catch (e) {
    return errorResponse(e, 'Could not update location / area.');
  }
}
