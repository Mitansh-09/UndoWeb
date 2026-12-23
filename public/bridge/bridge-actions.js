export function registerActions(actions){
 actions.register({name:'get_transaction',description:'Read public description of UndoWeb recovery capabilities.',effect:'read',callerOrigins:['*'],inputSchema:{type:'object',properties:{},additionalProperties:false},execute:()=>({name:'UndoWeb',capabilities:['transaction reconciliation','user-approved cancellation','idempotent requests','receipt checksum'],demo:true})});
}
